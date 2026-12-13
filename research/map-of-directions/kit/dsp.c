// Small DSP kit for the sound sketches. All from scratch, no samples. Compiled once to dsp.so.
#include <math.h>
#include <stdlib.h>
#include <string.h>
// direct form II transposed biquad, fixed coefficients (b0 b1 b2 a1 a2), in place
void biquad(double *x, long n, double b0, double b1, double b2, double a1, double a2) {
  double z1 = 0, z2 = 0;
  for (long i = 0; i < n; i++) { double in = x[i], out = b0 * in + z1; z1 = b1 * in - a1 * out + z2; z2 = b2 * in - a2 * out; x[i] = out; }
}
// state variable filter (Chamberlin/TPT) with per-sample cutoff in Hz and per-sample resonance q (>=0.5).
// mode 0 lowpass, 1 bandpass, 2 highpass, 3 notch. out may equal x.
void svf(const double *x, double *out, long n, const double *fc, const double *q, double sr, int mode) {
  double ic1 = 0, ic2 = 0;
  for (long i = 0; i < n; i++) {
    double f = fc[i]; if (f < 10) f = 10; if (f > sr * 0.45) f = sr * 0.45;
    double g = tan(M_PI * f / sr), k = 1.0 / (q[i] < 0.5 ? 0.5 : q[i]);
    double a1 = 1.0 / (1.0 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    double v3 = x[i] - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
    double lp = v2, bp = v1, hp = x[i] - k * v1 - v2;
    out[i] = mode == 0 ? lp : mode == 1 ? bp : mode == 2 ? hp : lp + hp;
  }
}
// one-pole lowpass with per-sample cutoff (Hz)
void onepole(const double *x, double *out, long n, const double *fc, double sr) {
  double z = 0;
  for (long i = 0; i < n; i++) { double a = 1.0 - exp(-2.0 * M_PI * fc[i] / sr); z += a * (x[i] - z); out[i] = z; }
}
// feedback delay: out = x + fb * lowpassed(out delayed). delay in samples (fixed), damp = one-pole coefficient 0..1 (1 = no damping)
void fbdelay(const double *x, double *out, long n, long delay, double fb, double damp) {
  double *buf = calloc(delay, sizeof(double)); long w = 0; double z = 0;
  for (long i = 0; i < n; i++) { double d = buf[w]; z += damp * (d - z); double y = x[i] + fb * z; buf[w] = y; out[i] = y; if (++w >= delay) w = 0; }
  free(buf);
}
// delay line with a per-sample (fractional, linearly interpolated) delay time in samples and feedback. For chorus, flange, tape wobble, glides.
void vardelay(const double *x, double *out, long n, const double *delay, double maxdelay, double fb) {
  long m = (long)maxdelay + 4; double *buf = calloc(m, sizeof(double)); long w = 0;
  for (long i = 0; i < n; i++) {
    double d = delay[i]; if (d < 1) d = 1; if (d > maxdelay) d = maxdelay;
    double rp = (double)w - d; while (rp < 0) rp += m; long i0 = (long)rp; double fr = rp - i0; long i1 = i0 + 1; if (i1 >= m) i1 -= m;
    double y = buf[i0] * (1 - fr) + buf[i1] * fr; buf[w] = x[i] + fb * y; out[i] = y; if (++w >= m) w = 0;
  }
  free(buf);
}
// envelope follower: attack and release time constants in seconds
void follower(const double *x, double *out, long n, double att, double rel, double sr) {
  double ca = exp(-1.0 / (att * sr)), cr = exp(-1.0 / (rel * sr)), e = 0;
  for (long i = 0; i < n; i++) { double a = fabs(x[i]); e = a > e ? ca * e + (1 - ca) * a : cr * e + (1 - cr) * a; out[i] = e; }
}
// bank of decaying resonators (modal synthesis): each mode a two-pole resonator at freq f with decay time t60, gain g; sum to out
void modal(const double *x, double *out, long n, const double *f, const double *t60, const double *g, int modes, double sr) {
  memset(out, 0, n * sizeof(double));
  for (int m = 0; m < modes; m++) {
    double r = pow(10.0, -3.0 / (t60[m] * sr)), w = 2 * M_PI * f[m] / sr, a1 = -2 * r * cos(w), a2 = r * r, y1 = 0, y2 = 0, gg = g[m] * (1 - r);
    for (long i = 0; i < n; i++) { double y = gg * x[i] - a1 * y1 - a2 * y2; y2 = y1; y1 = y; out[i] += y; }
  }
}
