// MobileDAW: a read-only analysis probe on one device's output (the device whose card is on screen).
// It never changes the audio. Per block: a 32-band spectrum (log-spaced band-pass filters, 30 Hz .. 16 kHz, on the mono sum),
// the left / right RMS, the left-right correlation and the stereo width (side RMS over mid RMS), and the peak.
// read(): [1, band dB x32, rmsL dB, rmsR dB, correlation -1..1, width 0..2+, peak dB] = 38 values; levels decay between reads.
#pragma once
#include <cmath>
#include <cstring>

struct Probe {
  static const int NB = 32;
  double b0[NB], b2[NB], a1[NB], a2[NB], z1[NB], z2[NB], e[NB];
  double sL = 0, sR = 0, sLR = 0, sM = 0, sS = 0, pk = 0; long cnt = 0; double srate = 0;
  float hold[NB]; float holdL = -100, holdR = -100, holdC = 1, holdW = 0, holdP = -100;
  void init(double sr) {
    srate = sr;
    for (int b = 0; b < NB; b++) {   // RBJ band-pass (constant 0 dB peak gain), centre frequencies log-spaced
      double f = 30.0 * std::pow(16000.0 / 30.0, (b + 0.5) / NB), w = 2 * M_PI * std::fmin(f, sr * 0.45) / sr, q = 4.3, al = std::sin(w) / (2 * q), a0 = 1 + al;
      b0[b] = al / a0; b2[b] = -al / a0; a1[b] = -2 * std::cos(w) / a0; a2[b] = (1 - al) / a0; z1[b] = z2[b] = 0; e[b] = 0; hold[b] = -100;
    }
    sL = sR = sLR = sM = sS = pk = 0; cnt = 0; holdL = holdR = holdP = -100; holdC = 1; holdW = 0;
  }
  void feed(const float* L, const float* R, int n) {
    for (int i = 0; i < n; i++) {
      double l = L[i], r = R[i], m = 0.5 * (l + r), s = 0.5 * (l - r);
      sL += l * l; sR += r * r; sLR += l * r; sM += m * m; sS += s * s;
      double a = std::fabs(l) > std::fabs(r) ? std::fabs(l) : std::fabs(r); if (a > pk) pk = a;
      for (int b = 0; b < NB; b++) {   // transposed direct form II
        double y = b0[b] * m + z1[b]; z1[b] = -a1[b] * y + z2[b]; z2[b] = b2[b] * m - a2[b] * y; e[b] += y * y;
      }
    }
    cnt += n;
  }
  static float db(double p) { return p > 1e-12 ? (float)(10 * std::log10(p)) : -100.f; }
  int read(float* out) {
    if (cnt > 0) {
      double k = 1.0 / cnt;
      for (int b = 0; b < NB; b++) { float v = db(e[b] * k * 2); hold[b] = v > hold[b] ? v : (float)(hold[b] + (v - hold[b]) * 0.35); e[b] = 0; }
      float l = db(sL * k), r = db(sR * k); holdL = l; holdR = r;
      double den = std::sqrt(sL * sR); holdC = den > 1e-12 ? (float)(sLR / den) : 1.f;
      holdW = sM > 1e-12 ? (float)std::sqrt(sS / sM) : (sS > 1e-12 ? 2.f : 0.f);
      holdP = pk > 1e-6 ? (float)(20 * std::log10(pk)) : -100.f;
      sL = sR = sLR = sM = sS = pk = 0; cnt = 0;
    } else {   // nothing came through (stopped, bypassed): fall away
      for (int b = 0; b < NB; b++) hold[b] = hold[b] > -100 ? hold[b] - 3 : -100;
      holdL = holdL > -100 ? holdL - 3 : -100; holdR = holdR > -100 ? holdR - 3 : -100; holdP = -100;
    }
    out[0] = 1; for (int b = 0; b < NB; b++) out[1 + b] = hold[b];
    out[33] = holdL; out[34] = holdR; out[35] = holdC; out[36] = holdW; out[37] = holdP;
    return 38;
  }
};
