# tiny WAV/AIFF-agnostic loader via the stdlib 'wave' module (16/24/32-bit int or 32-bit float WAV)
import struct, numpy as np
def load(path):
    with open(path, 'rb') as f: data = f.read()
    assert data[:4] == b'RIFF' and data[8:12] == b'WAVE', 'not a WAV'
    p = 12; fmt = None; pcm = None
    while p + 8 <= len(data):
        cid = data[p:p+4]; size = struct.unpack('<I', data[p+4:p+8])[0]
        if cid == b'fmt ': fmt = struct.unpack('<HHIIHH', data[p+8:p+24])
        elif cid == b'data':
            if size == 0 or size == 0xFFFFFFFF or p + 8 + size > len(data): size = len(data) - p - 8  # unfinished header (killed recorder)
            pcm = data[p+8:p+8+size]; break
        p += 8 + size + (size & 1)
    tag, ch, sr, _, _, bits = fmt
    if tag == 0xFFFE: tag = 3 if bits == 32 and False else 1
    if tag == 3 and bits == 32: x = np.frombuffer(pcm[:len(pcm)//4*4], dtype='<f4')
    elif bits == 16: x = np.frombuffer(pcm[:len(pcm)//2*2], dtype='<i2') / 32768.0
    elif bits == 32: x = np.frombuffer(pcm[:len(pcm)//4*4], dtype='<i4') / 2147483648.0
    elif bits == 24:
        b = np.frombuffer(pcm[:len(pcm)//3*3], dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:,0] | (b[:,1] << 8) | (b[:,2] << 16); v = np.where(v >= 1<<23, v - (1<<24), v); x = v / 8388608.0
    else: raise ValueError('unsupported format %r' % (fmt,))
    x = x[:len(x)//ch*ch].reshape(-1, ch)
    return sr, x
