# Radioactivity and Statistics — Model

The physics this simulation is about, and the choices behind how it is computed. Architecture and
PASCO Geiger-counter protocol details are in
[implementation-notes.md](./implementation-notes.md).

## Overview

A radioactive source decays at random — simulated on the **Simulation** screen or measured live
with a PASCO Wireless Geiger Counter on the **Geiger Counter** screen. Each nucleus decays
independently, and
over any span short compared with the half-life the average rate is constant.
Those two facts — independence and a constant mean rate — are the definition of
a **Poisson process**, and they are the whole content of the sim.

The measurement is deliberately primitive: point a detector at a source, count
how many decays register in a fixed interval, write the number down, repeat.
Every number in the sim comes from that one operation.

## The consequence students are meant to meet

Repeat the measurement on a source that is not changing and the answers still
differ — 18, 23, 19, 26, 17. Nothing about the source or the detector varied.
The scatter is not experimental sloppiness; it is the physics.

If the number of decays in an interval is Poisson with mean λ, then

$$P(k;\lambda) = \frac{e^{-\lambda}\lambda^{k}}{k!}$$

and the distribution's variance **equals** its mean:

$$\sigma = \sqrt{\lambda}$$

This is the sim's central claim and it is falsifiable on screen: collect a run,
read off the measured standard deviation *s*, and compare it with √mean. The
statistics panel places those two rows adjacent for exactly that reason.

## Two spreads, which are not the same thing

The most common confusion in counting experiments, so both are reported:

| Quantity | Meaning | Behaviour as N grows |
|---|---|---|
| **s** (standard deviation) | how much a *single* measurement scatters | converges on the true σ; does **not** shrink |
| **s/√N** (standard deviation of the mean) | how precisely the *mean* is known | shrinks as 1/√N |

Taking more data does not make an individual measurement more repeatable. It
makes the *average* better determined. A run of 100 intervals has the same *s*
as a run of 10 and a standard error about three times smaller.

## The Gaussian limit

For large λ the Poisson distribution approaches a Gaussian with the same mean
and σ = √λ. Either screen can draw that Gaussian on top of the histogram.

The approximation is not uniformly good, and the sim lets that be seen. At the
peak the two agree to a fraction of a percent even at λ = 100; one standard
deviation out they still differ by about 3%, and the discrepancy falls only as
1/√λ. At the low counting rates a classroom source and a short interval produce,
the Poisson distribution is visibly skewed and the Gaussian is visibly wrong in
the tails. This is why the Poisson curve is shown by default and the Gaussian is
opt-in, and why `tests/common/model/Statistics.test.ts` asserts the convergence
rather than mere agreement.

## The three curves

| Curve | Parameters | Free parameters | What it tests |
|---|---|---|---|
| Poisson | λ = measured mean | none | is the process Poisson at all? |
| Gaussian prediction | μ = mean, σ = √mean | none | is λ large enough for the normal limit? |
| Gaussian fit | A, μ, σ all floated | three | does the fitted σ come out at √mean? |

Only the third is a fit. The first two are predictions with nothing adjusted to
suit the data, which is what makes their agreement (or failure) meaningful.

## Computational choices

**Welford's algorithm** computes mean and variance in one pass. The textbook
Σx² − (Σx)²/N form catastrophically loses precision when the mean is large
relative to the spread — precisely the high-count-rate case.

**Log-space Poisson.** P(k;λ) is evaluated as
exp(−λ + k ln λ − ln k!) with ln k! from a Lanczos log-gamma. At λ = 200 both
λ^k and k! overflow a double long before their ratio does.

**Per-bin summation, not density sampling.** A histogram bin covering several
integer outcomes gets the *sum* of P(k;λ) over the integers it contains.
Sampling a continuous density at the bin centre would be wrong for wide bins and
small λ, where the distribution is skewed.

**Integer bins.** Counts are integers, so bin edges stay on integers and the bin
width is a positive integer. Fractional bins would capture differing numbers of
possible outcomes and produce a spurious comb pattern. Bars are drawn centred on
the counts they hold, so a unit bar sits on its own count and lines up with the
Gaussian curves. A chart holds at most 200 bins: a width too narrow for the data is
widened, and the panel says which width was drawn.

**Bin count, not just bin width.** Freedman–Diaconis (2·IQR·N^(−1/3)) optimises
density estimation, not legibility: on the default 20-sample run it yields about
four bars, which shows no distribution at all. The width is therefore narrowed
until there are at least eight bins, and widened past thirty.

**Maximum-likelihood fitting.** The Gaussian fit minimises the Poisson
likelihood-ratio statistic 2 Σ [mᵢ − nᵢ + nᵢ ln(nᵢ/mᵢ)] for bins expected to hold mᵢ
measurements and found to hold nᵢ. Least squares with √nᵢ errors is only right for
well-filled bins. On a 20-sample run most bins hold zero, one or two, and it gave a σ
wrong by more than a factor of two about a quarter of the time. Ten empty bins are
added on each side before fitting, because seeing nothing beyond the extremes is part
of the data. No fit is shown below ten samples, or if the iteration does not converge.

**Reduced χ².** χ² per degree of freedom (bins − 3) is reported over the bins on
screen, each weighted by 1/max(nᵢ, 1). Near 1 means
the model describes the data about as well as the counting noise allows; much
above 1 means it does not; much below 1 usually means the bins are too wide.

## The simulated source

The simulated source draws the number of events in an interval directly from a
Poisson distribution with mean = activity × dt, rather than simulating individual
decays. That is exact — the count in a window of a Poisson process is itself
Poisson — and makes the result independent of frame rate. Knuth's product
algorithm is used for λ up to 30. A larger λ is split into equal parts drawn separately
and added, which is still exact. A Gaussian draw would lose the skew, and at 100× speed
a whole interval can be a single draw.

The simulated source matters pedagogically, not just as a fallback: it is the
only source whose true λ is known, so it is the only place the σ = √λ prediction
can be checked against an answer known in advance.

## Timing

The counting cycle runs continuously, whether or not the sim is recording,
exactly as a bench counter does. Recording only decides whether completed
intervals are kept.

Each interval's remainder is carried forward rather than zeroed, so intervals do
not drift against the frame rate over a long run. A very large `dt` — what a
backgrounded browser tab hands back on return — is clamped, because that elapsed
wall time was never actually observed and must not become fabricated
measurements. A real counter goes on counting during such a gap, or while another
screen is showing, so on return the interval in progress is discarded together with
the counts that arrived.

A run has one counting interval. Changing it restarts the interval in progress, and
recording again then starts a new run, since counts over different lengths of time are
not one distribution. Changing the activity during a run is allowed, and the exported
file says from which sample the new value applies.

Without a connected counter there is nothing to record. If the counter is lost during a
run, the run stops and keeps the intervals already completed.

## Hardware

See [`implementation-notes.md`](implementation-notes.md) for the PASCO Bluetooth
protocol, the confirmed clear-on-read behaviour of the `CountRate` register
under polling, and the status of the USB transport.

## Simplifications and assumptions

- **Stationary Poisson rate (no source depletion, dead time or background subtraction).** On the
  Simulation screen the mean activity is strictly constant with zero detector dead time. On the
  Geiger Counter screen, high count rates can incur physical Geiger–Müller dead-time losses and
  ambient background is included in the raw counts unless measured separately by the class.
- **Empty-bin variance floor in the reported `χ²`.** Empty bins get weight `1` (`σᵢ = 1`) so they
  stay finite. The fit itself uses the likelihood and needs no floor.

## References

- John R. Taylor, *An Introduction to Error Analysis*, 2nd ed. (University Science Books, 1997),
  Ch. 11 (Poisson distribution, `σ = √λ`, and counting experiments) & Ch. 12 (`χ²` test).
- Philip R. Bevington & D. Keith Robinson, *Data Reduction and Error Analysis for the Physical
  Sciences*, 3rd ed., Poisson statistics and weighted Gaussian fitting.
- PASCO Scientific, *Wireless Geiger Counter (PS-3238) Manual* (`012-16071`).
