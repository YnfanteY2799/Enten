#[cfg(test)]
pub(crate) mod tests;

use crate::Error;
use std::{ffi::CString, num::NonZeroU32, str::FromStr};

#[derive(Debug, Clone)]
pub struct BindDevice {
    #[allow(unused)]
    index: NonZeroU32,
    #[allow(unused)]
    name: CString,
    /// Enten: the adapter's own address. Sockets bind to it on Windows.
    #[cfg(windows)]
    source_ip: std::net::IpAddr,
}

impl BindDevice {
    #[cfg(not(windows))]
    pub fn new_from_name(name: &str) -> crate::Result<Self> {
        let name = CString::new(name).map_err(|_| Error::BindDeviceInvalid)?;

        let index = unsafe { libc::if_nametoindex(name.as_ptr()) };
        let index = NonZeroU32::new(index)
            .ok_or_else(|| Error::BindDeviceInvalidError(std::io::Error::last_os_error()))?;
        Ok(Self { index, name })
    }

    #[cfg(windows)]
    pub fn new_from_name(name: &str) -> crate::Result<Self> {
        use network_interface::{NetworkInterface, NetworkInterfaceConfig};
        use std::net::IpAddr;

        let nic = NetworkInterface::show()
            .map_err(|e| Error::BindDeviceInvalidError(std::io::Error::other(e)))?
            .into_iter()
            .find(|nic| nic.name == name)
            .ok_or(Error::BindDeviceInvalid)?;
        let ips = || nic.addr.iter().map(|addr| addr.ip());
        let source_ip = ips()
            .find(|ip| matches!(ip, IpAddr::V4(ip) if !ip.is_link_local() && !ip.is_unspecified()))
            .or_else(|| {
                ips().find(|ip| {
                    matches!(ip, IpAddr::V6(ip) if !ip.is_unicast_link_local() && !ip.is_unspecified())
                })
            })
            .ok_or(Error::BindDeviceInvalid)?;
        Ok(Self {
            index: NonZeroU32::new(nic.index).ok_or(Error::BindDeviceInvalid)?,
            name: CString::new(name).map_err(|_| Error::BindDeviceInvalid)?,
            source_ip,
        })
    }

    /// Enten: IPv4 when the adapter has it. Traffic of the other family is refused.
    #[cfg(windows)]
    pub fn source_ip(&self) -> std::net::IpAddr {
        self.source_ip
    }

    pub fn index(&self) -> NonZeroU32 {
        self.index
    }

    pub fn name(&self) -> &str {
        // We constructed from a string so this can't fail
        unsafe { std::str::from_utf8_unchecked(self.name.to_bytes()) }
    }

    #[cfg(target_os = "macos")]
    pub fn bind_sref(&self, sref: &socket2::Socket, is_v6: bool) -> crate::Result<()> {
        if is_v6 {
            sref.bind_device_by_index_v6(Some(self.index))
                .map_err(Error::BindDeviceSetDeviceError)
        } else {
            sref.bind_device_by_index_v4(Some(self.index))
                .map_err(Error::BindDeviceSetDeviceError)
        }
    }

    #[cfg(not(any(target_os = "macos", windows)))]
    pub fn bind_sref(&self, sref: &socket2::Socket, _is_v6: bool) -> crate::Result<()> {
        let name = self.name.as_bytes_with_nul();
        sref.bind_device(Some(name))
            .map_err(Error::BindDeviceSetDeviceError)
    }

    #[cfg(windows)]
    pub fn bind_sref(&self, sref: &socket2::Socket, is_v6: bool) -> crate::Result<()> {
        use std::{net::IpAddr, os::windows::io::AsRawSocket};

        const IPPROTO_IP: i32 = 0;
        const IPPROTO_IPV6: i32 = 41;
        // The same number for IP_UNICAST_IF and IPV6_UNICAST_IF.
        const UNICAST_IF: i32 = 31;

        if is_v6 != self.source_ip.is_ipv6() {
            return Err(Error::BindDeviceSetDeviceError(
                std::io::ErrorKind::AddrNotAvailable.into(),
            ));
        }
        // IPv4 takes the index in network byte order, IPv6 in host byte order.
        let (level, value) = if is_v6 {
            (IPPROTO_IPV6, self.index.get())
        } else {
            (IPPROTO_IP, self.index.get().to_be())
        };
        let result = unsafe {
            libc::setsockopt(
                sref.as_raw_socket() as _,
                level,
                UNICAST_IF,
                (&raw const value).cast(),
                size_of::<u32>() as _,
            )
        };
        if result != 0 {
            return Err(Error::BindDeviceSetDeviceError(
                std::io::Error::last_os_error(),
            ));
        }
        // UNICAST_IF does not cover multicast. Only UDP sockets take this, so a TCP failure is fine.
        let multicast = match self.source_ip {
            IpAddr::V4(ip) => sref.set_multicast_if_v4(&ip),
            IpAddr::V6(_) => sref.set_multicast_if_v6(self.index.get()),
        };
        if sref.r#type().ok() == Some(socket2::Type::DGRAM) {
            multicast.map_err(Error::BindDeviceSetDeviceError)?;
        }
        Ok(())
    }
}

impl FromStr for BindDevice {
    type Err = crate::Error;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        Self::new_from_name(s)
    }
}
