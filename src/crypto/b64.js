// Base64URL <-> ArrayBuffer helpers (no TS)
export const b64u = {
    enc(buf) {
      const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      let s = btoa(String.fromCharCode(...b));
      return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    },
    dec(s) {
      s = s.replace(/-/g, '+').replace(/_/g, '/');
      const pad = s.length % 4 ? 4 - (s.length % 4) : 0;
      s += '='.repeat(pad);
      const bin = atob(s);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out.buffer;
    }
  };
  