const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parseAuthority(value) {
  if (typeof value !== "string" || !/^(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::\d{1,5})?$/i.test(value)) return null;
  try {
    const parsed = new URL(`http://${value}`);
    // Do not accept alternate numeric encodings or a trailing dot as local origins.
    const normalized = value.toLowerCase().replace(/:80$/, "");
    return parsed.host === normalized ? parsed : null;
  } catch {
    return null;
  }
}

export function createHttpBoundary(publicOrigin) {
  let publicAddress;
  if (publicOrigin) {
    try {
      publicAddress = new URL(publicOrigin);
      if (publicAddress.protocol !== "https:" || publicOrigin !== publicAddress.origin ||
          !parseAuthority(publicAddress.host) || LOOPBACK_HOSTS.has(publicAddress.hostname)) {
        throw new Error("Not a public HTTPS origin");
      }
    } catch {
      throw new Error("MOTIONWEB_PUBLIC_ORIGIN must be an exact HTTPS origin, with no trailing slash.");
    }
  }

  return (req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    const authority = parseAuthority(req.headers.host);
    const loopback = authority && LOOPBACK_HOSTS.has(authority.hostname);
    const proxied = authority && publicAddress && authority.host === publicAddress.host;
    if (!loopback && !proxied) {
      return res.status(403).json({ error: "This hostname is not enabled for MotionWeb." });
    }
    if (/^\/api(?:\/|$)/i.test(req.path)) {
      res.set("Cache-Control", "no-store");
      const expectedOrigin = proxied ? publicAddress.origin : authority.origin;
      const origin = req.get("origin");
      const site = req.get("sec-fetch-site");
      if ((origin !== undefined && origin !== expectedOrigin) ||
          (site !== undefined && site !== "same-origin" && site !== "none")) {
        return res.status(403).json({ error: "MotionWeb API requests must come from the studio origin." });
      }
    }
    next();
  };
}
