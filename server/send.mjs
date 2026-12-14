import { lookup } from 'node:dns';
import { request } from 'node:https';
import ipaddr from 'ipaddr.js';

// Check the actual connection address. Never resolve a second time or
// follow redirects. Keep the hostname for TLS certificate verification.
export function publicAddress(address) {
  const ip = ipaddr.parse(address);
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::'), 3));
}

export function send(url, { method, headers, body, signal }) {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method,
        headers,
        signal,
        agent: false,
        autoSelectFamily: false,
        lookup(host, options, done) {
          lookup(host, { family: options.family }, (err, address, family) => {
            if (err || !publicAddress(address)) return done(new Error('Unavailable destination'));
            done(null, address, family);
          });
        },
      },
      (res) => {
        res.destroy();
        resolve();
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}
