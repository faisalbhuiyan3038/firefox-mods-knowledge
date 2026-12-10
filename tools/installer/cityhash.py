"""CityHash64 (v1.0, the version Firefox bundles), to find an install's default profile.

Firefox keys each install in profiles.ini / installs.ini as [Install<HASH>], where HASH is
CityHash64 of the install folder's path as UTF-16 bytes, in upper-case hex.
"""

M = (1 << 64) - 1
K0 = 0xc3a5c85c97cb3127
K1 = 0xb492b66fbe98f273
K2 = 0x9ae16a3b2f90404f
K3 = 0xc949d7c7509e6557
KMUL = 0x9ddfea08eb382d69


def _f64(s, i):
    return int.from_bytes(s[i:i + 8], "little")


def _f32(s, i):
    return int.from_bytes(s[i:i + 4], "little")


def _rot(v, n):
    return v if n == 0 else ((v >> n) | (v << (64 - n))) & M


def _rot1(v, n):  # RotateByAtLeast1
    return ((v >> n) | (v << (64 - n))) & M


def _shift_mix(v):
    return v ^ (v >> 47)


def _len16(u, v):
    a = ((u ^ v) * KMUL) & M
    a ^= a >> 47
    b = ((v ^ a) * KMUL) & M
    b ^= b >> 47
    return (b * KMUL) & M


def _len0to16(s, n):
    if n > 8:
        a, b = _f64(s, 0), _f64(s, n - 8)
        return _len16(a, _rot1((b + n) & M, n)) ^ b
    if n >= 4:
        a = _f32(s, 0)
        return _len16((n + (a << 3)) & M, _f32(s, n - 4))
    if n > 0:
        a, b, c = s[0], s[n >> 1], s[n - 1]
        y = (a + (b << 8)) & 0xFFFFFFFF
        z = (n + (c << 2)) & 0xFFFFFFFF
        return (_shift_mix(((y * K2) ^ (z * K3)) & M) * K2) & M
    return K2


def _len17to32(s, n):
    a = (_f64(s, 0) * K1) & M
    b = _f64(s, 8)
    c = (_f64(s, n - 8) * K2) & M
    d = (_f64(s, n - 16) * K0) & M
    return _len16((_rot((a - b) & M, 43) + _rot(c, 30) + d) & M,
                  (a + _rot(b ^ K3, 20) - c + n) & M)


def _len33to64(s, n):
    z = _f64(s, 24)
    a = (_f64(s, 0) + (n + _f64(s, n - 16)) * K0) & M
    b = _rot((a + z) & M, 52)
    c = _rot(a, 37)
    a = (a + _f64(s, 8)) & M
    c = (c + _rot(a, 7)) & M
    a = (a + _f64(s, 16)) & M
    vf = (a + z) & M
    vs = (b + _rot(a, 31) + c) & M
    a = (_f64(s, 16) + _f64(s, n - 32)) & M
    z = _f64(s, n - 8)
    b = _rot((a + z) & M, 52)
    c = _rot(a, 37)
    a = (a + _f64(s, n - 24)) & M
    c = (c + _rot(a, 7)) & M
    a = (a + _f64(s, n - 16)) & M
    wf = (a + z) & M
    ws = (b + _rot(a, 31) + c) & M
    r = _shift_mix(((vf + ws) * K2 + (wf + vs) * K0) & M)
    return (_shift_mix((r * K0 + vs) & M) * K2) & M


def _weak32(w, x, y, z, a, b):
    a = (a + w) & M
    b = _rot((b + a + z) & M, 21)
    c = a
    a = (a + x + y) & M
    b = (b + _rot(a, 44)) & M
    return (a + z) & M, (b + c) & M


def _weak32s(s, i, a, b):
    return _weak32(_f64(s, i), _f64(s, i + 8), _f64(s, i + 16), _f64(s, i + 24), a, b)


def cityhash64(s):
    n = len(s)
    if n <= 32:
        return _len0to16(s, n) if n <= 16 else _len17to32(s, n)
    if n <= 64:
        return _len33to64(s, n)
    x = _f64(s, n - 40)
    y = (_f64(s, n - 16) + _f64(s, n - 56)) & M
    z = _len16((_f64(s, n - 48) + n) & M, _f64(s, n - 24))
    v = _weak32s(s, n - 64, n, z)
    w = _weak32s(s, n - 32, (y + K1) & M, x)
    x = (x * K1 + _f64(s, 0)) & M
    left = (n - 1) & ~63
    i = 0
    while True:
        x = (_rot((x + y + v[0] + _f64(s, i + 8)) & M, 37) * K1) & M
        y = (_rot((y + v[1] + _f64(s, i + 48)) & M, 42) * K1) & M
        x ^= w[1]
        y = (y + v[0] + _f64(s, i + 40)) & M
        z = (_rot((z + w[0]) & M, 33) * K1) & M
        v = _weak32s(s, i, (v[1] * K1) & M, (x + w[0]) & M)
        w = _weak32s(s, i + 32, (z + w[1]) & M, (y + _f64(s, i + 16)) & M)
        z, x = x, z
        i += 64
        left -= 64
        if left == 0:
            break
    return _len16((_len16(v[0], w[0]) + _shift_mix(y) * K1 + z) & M, (_len16(v[1], w[1]) + x) & M)


def install_hash(install_dir):
    """The [Install<HASH>] key Firefox uses for an install folder."""
    return format(cityhash64(str(install_dir).encode("utf-16-le")), "X")


if __name__ == "__main__":
    import sys
    for arg in sys.argv[1:] or [r"C:\Program Files\Mozilla Firefox"]:
        print(install_hash(arg), arg)
