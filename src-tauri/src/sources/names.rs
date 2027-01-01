//! Names asked over one network adapter (F93, Windows). The lookup of the system asks the name servers of any adapter
//! it likes, also of one beside the VPN. Here the question goes to the name servers of the chosen adapter, through it.

use std::io;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

use windows::Win32::Foundation::ERROR_BUFFER_OVERFLOW;
use windows::Win32::NetworkManagement::Dns::{
    DNS_QUERY_NO_MULTICAST, DNS_QUERY_NO_NETBT, DNS_QUERY_REQUEST, DNS_QUERY_RESULT, DNS_RECORDW,
    DNS_TYPE_A, DNS_TYPE_AAAA, DnsFree, DnsFreeRecordList, DnsQueryEx,
};
use windows::Win32::NetworkManagement::IpHelper::{
    GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_FRIENDLY_NAME, GAA_FLAG_SKIP_MULTICAST,
    GAA_FLAG_SKIP_UNICAST, GetAdaptersAddresses, IP_ADAPTER_ADDRESSES_LH,
    IP_ADAPTER_DNS_SERVER_ADDRESS_XP,
};
use windows::Win32::Networking::WinSock::{AF_INET6, AF_UNSPEC, SOCKADDR_IN6};
use windows::core::PCWSTR;

/// What an adapter has to ask names of.
#[derive(Debug, PartialEq, Eq)]
enum NameServers {
    Own,
    Nobody,
    /// No adapter has this number, any more.
    NoAdapter,
}

/// The addresses of `name`, asked over the adapter with the number `index`. `v6` is the family of the address that
/// the requests leave from: the other family could not be reached from it.
pub async fn over_adapter(index: u32, name: String, v6: bool) -> io::Result<Vec<IpAddr>> {
    // Every call here waits for its answer.
    let asked = tokio::task::spawn_blocking(move || match name_servers(index) {
        NameServers::Own => ask(index, &name, v6),
        // A VPN that leaves the names to the system. The system's own name servers cannot be asked over a chosen
        // adapter, and asked its own way the question may go beside the adapter. So nobody is asked.
        NameServers::Nobody => Err(io::Error::other(
            "the network adapter that downloads use has no name server of its own, so no name is looked up",
        )),
        NameServers::NoAdapter => Err(io::Error::other(
            "the network adapter that downloads use is not there",
        )),
    });
    asked.await.map_err(io::Error::other)?
}

/// Asks the system, which asks only the name servers of this adapter and only through it.
fn ask(index: u32, name: &str, v6: bool) -> io::Result<Vec<IpAddr>> {
    let wide: Vec<u16> = name.encode_utf16().chain([0]).collect();
    let request = DNS_QUERY_REQUEST {
        // `DNS_QUERY_REQUEST_VERSION1`.
        Version: 1,
        QueryName: PCWSTR(wide.as_ptr()),
        QueryType: if v6 { DNS_TYPE_AAAA.0 } else { DNS_TYPE_A.0 },
        // Not by a call into the local network either.
        QueryOptions: u64::from(DNS_QUERY_NO_MULTICAST.0 | DNS_QUERY_NO_NETBT.0),
        InterfaceIndex: index,
        ..Default::default()
    };
    let mut result = DNS_QUERY_RESULT {
        Version: 1,
        ..Default::default()
    };
    // SAFETY: both structs and `wide`, which ends with a zero, live across the call. Without a completion callback
    // the call returns when the answer is there, so nothing of them is kept.
    let code = unsafe { DnsQueryEx(&request, &mut result, None) };
    let records = result.pQueryRecords.cast::<DNS_RECORDW>();
    let mut found = Vec::new();
    let mut next = records.cast_const();
    // SAFETY: the list is the system's and stays until `DnsFree`. A record is read as the kind that it says it is.
    unsafe {
        while let Some(record) = next.as_ref() {
            // An answer also holds the other names that the name stands for.
            if record.wType == DNS_TYPE_A.0 {
                let address = record.Data.A.IpAddress.to_ne_bytes();
                found.push(IpAddr::V4(Ipv4Addr::from(address)));
            } else if record.wType == DNS_TYPE_AAAA.0 {
                let address = record.Data.AAAA.Ip6Address.IP6Byte;
                found.push(IpAddr::V6(Ipv6Addr::from(address)));
            }
            next = record.pNext;
        }
        if !records.is_null() {
            DnsFree(Some(records.cast()), DnsFreeRecordList);
        }
    }
    if found.is_empty() {
        return Err(io::Error::other(format!(
            "the name has no address over the network adapter that downloads use (DNS error {code})"
        )));
    }
    Ok(found)
}

fn name_servers(index: u32) -> NameServers {
    // Adapters without a number of their own say 0, and 0 would ask over every adapter.
    if index == 0 {
        return NameServers::NoAdapter;
    }
    let flags = GAA_FLAG_SKIP_UNICAST
        | GAA_FLAG_SKIP_ANYCAST
        | GAA_FLAG_SKIP_MULTICAST
        | GAA_FLAG_SKIP_FRIENDLY_NAME;
    // The size that the system says to start with. When that is too little, it says how much it needs.
    let mut size: u32 = 16 * 1024;
    for _ in 0..3 {
        // `u64`s, so that the structs of the system lie aligned.
        let mut space = vec![0u64; (size as usize).div_ceil(8)];
        let first = space.as_mut_ptr().cast::<IP_ADAPTER_ADDRESSES_LH>();
        let family = u32::from(AF_UNSPEC.0);
        // SAFETY: `space` holds `size` bytes and lives to the end of this turn. The system writes only inside it.
        let code = unsafe { GetAdaptersAddresses(family, flags, None, Some(first), &mut size) };
        if code == ERROR_BUFFER_OVERFLOW.0 {
            continue;
        }
        if code != 0 {
            break;
        }
        let mut next = first.cast_const();
        // SAFETY: after a success the list lies inside `space`, and every `Next` is null or points into it.
        while let Some(adapter) = unsafe { next.as_ref() } {
            // SAFETY: the number is there in every form of the struct.
            let number = unsafe { adapter.Anonymous1.Anonymous.IfIndex };
            if number == index || adapter.Ipv6IfIndex == index {
                // SAFETY: the list of name servers lies inside `space` too.
                return if unsafe { has_real(adapter.FirstDnsServerAddress) } {
                    NameServers::Own
                } else {
                    NameServers::Nobody
                };
            }
            next = adapter.Next;
        }
        break;
    }
    NameServers::NoAdapter
}

/// Whether the list holds a name server that exists. For an adapter without one, Windows lists three that nobody
/// has (`fec0:0:0:ffff::1` to `::3`).
///
/// # Safety
/// `first` is null, or the list that `GetAdaptersAddresses` gave, while its buffer lives.
unsafe fn has_real(first: *const IP_ADAPTER_DNS_SERVER_ADDRESS_XP) -> bool {
    const MADE_UP: [u8; 8] = [0xfe, 0xc0, 0, 0, 0, 0, 0xff, 0xff];
    let mut next = first;
    // SAFETY: as the caller says. An address is read as IPv6 only when it says that it is one.
    unsafe {
        while let Some(server) = next.as_ref() {
            let address = server.Address.lpSockaddr;
            let made_up = address.as_ref().is_some_and(|any| {
                any.sa_family == AF_INET6
                    && address.cast::<SOCKADDR_IN6>().read().sin6_addr.u.Byte[..8] == MADE_UP
            });
            if !made_up {
                return true;
            }
            next = server.Next;
        }
    }
    false
}

/// An adapter of this computer that has name servers. `None` on a computer without a network.
#[cfg(test)]
pub fn with_name_servers() -> Option<u32> {
    if_addrs::get_if_addrs()
        .ok()?
        .into_iter()
        .filter_map(|adapter| adapter.index)
        .find(|index| name_servers(*index) == NameServers::Own)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The loopback of Windows: always there, always number 1, and without a name server.
    const LOOPBACK: u32 = 1;

    #[test]
    fn an_adapter_is_known_by_the_name_servers_it_has() {
        // The three that Windows makes up for it do not count.
        assert_eq!(name_servers(LOOPBACK), NameServers::Nobody);
        assert_eq!(name_servers(u32::MAX), NameServers::NoAdapter);
        // 0 would mean every adapter.
        assert_eq!(name_servers(0), NameServers::NoAdapter);
    }

    #[tokio::test]
    async fn a_name_is_not_asked_beside_an_adapter_that_is_gone() {
        let gone = over_adapter(u32::MAX, "localhost".into(), false).await;
        assert!(gone.unwrap_err().to_string().contains("not there"));
        // Nor beside one without a name server, though the system knows `localhost` by itself.
        let nobody = over_adapter(LOOPBACK, "localhost".into(), false).await;
        assert!(nobody.unwrap_err().to_string().contains("no name server"));
    }

    #[test]
    fn only_the_name_servers_of_the_adapter_are_asked() {
        // The loopback has none, so nothing is sent, and another adapter does not answer for it.
        assert!(ask(LOOPBACK, "example.org", false).is_err());
        let Some(adapter) = with_name_servers() else {
            return;
        };
        // What this computer knows by itself needs no question.
        let here = ask(adapter, "localhost", false).unwrap();
        assert_eq!(here, [IpAddr::V4(Ipv4Addr::LOCALHOST)]);
        let here = ask(adapter, "localhost", true).unwrap();
        assert_eq!(here, [IpAddr::V6(Ipv6Addr::LOCALHOST)]);
    }

    #[test]
    #[ignore = "asks a real name server; run by hand"]
    fn a_name_of_the_internet_is_found_over_the_adapter() {
        let adapter = with_name_servers().expect("an adapter with a name server");
        let found = ask(adapter, "example.org", false).unwrap();
        assert!(found.iter().all(IpAddr::is_ipv4), "{found:?}");
        // A name that stands for another name: only the addresses are taken.
        let found = ask(adapter, "www.wikipedia.org", false).unwrap();
        assert!(found.iter().all(IpAddr::is_ipv4), "{found:?}");
        assert!(ask(adapter, "no-such-name.example.org", false).is_err());
    }
}
