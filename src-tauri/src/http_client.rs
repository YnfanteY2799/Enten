//! What every HTTP client of the app starts from.

use reqwest::{Client, ClientBuilder, Proxy};

const USER_AGENT: &str = concat!(
    "Enten/",
    env!("CARGO_PKG_VERSION"),
    " (local; +https://enten.app)"
);

/// Names the app, and goes through the proxy when there is one. The error is a proxy URL that does not parse.
pub fn builder(proxy_url: Option<&str>) -> reqwest::Result<ClientBuilder> {
    let builder = Client::builder().user_agent(USER_AGENT);
    Ok(match proxy_url.filter(|url| !url.is_empty()) {
        Some(url) => builder.proxy(Proxy::all(url)?),
        None => builder,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    /// Takes one request and gives back what the client sent.
    async fn one_request(listener: TcpListener) -> String {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut request = vec![0; 4096];
        let read = socket.read(&mut request).await.unwrap();
        socket
            .write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 0\r\nconnection: close\r\n\r\n")
            .await
            .unwrap();
        String::from_utf8_lossy(&request[..read]).into_owned()
    }

    #[tokio::test]
    async fn requests_name_the_app_and_go_through_the_proxy() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let proxy = format!("http://{}", listener.local_addr().unwrap());
        let client = builder(Some(&proxy)).unwrap().build().unwrap();
        let (request, response) = tokio::join!(
            one_request(listener),
            client.get("http://files.example/a").send()
        );
        response.unwrap();
        assert!(
            request.starts_with("GET http://files.example/a "),
            "{request}"
        );
        assert!(request.contains(USER_AGENT), "{request}");
    }

    #[test]
    fn a_broken_proxy_is_an_error_not_a_direct_connection() {
        assert!(builder(Some("http://")).is_err());
        assert!(builder(Some("")).is_ok(), "no proxy set");
    }
}
