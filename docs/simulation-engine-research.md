# HoopDuel — Basketball Simulation Engine Research & Engineering Blueprint

**Scope:** Live Drafts, $15 Dynasty and Final 24  
**Research status:** Completed, including read-only inspection and simulation testing of the existing codebase.  
**Implementation status:** No files modified, migrations written, specifications changed, PRs opened or deployments performed during research.

> Research snapshot, 30 December 2026. This document preserves the research for Antigravity. Existing locked product specifications remain authoritative. Numerical proposals and pseudocode are for evaluation only. Source links have been converted to ordinary Markdown.

---

# Executive summary

**HoopDuel should adopt one deterministic possession simulation kernel, with separate orchestration layers for full games, playoff series and Final 24.**

The existing Dynasty v3 engine provides a useful starting point. However, I would retain its interfaces, existing game mechanics and deterministic infrastructure while substantially redesigning the mathematical model underneath it.

The most important architectural principle is that **basketball outcomes should emerge from basketball events**.

A team should win because it generated better shots, protected possession, rebounded effectively and defended the opponent's strengths. Every point in the final score should correspond to an actual scoring event.

## Recommended architecture at a glance

| Component | Recommendation |
|---|---|
| Simulation architecture | Unified possession kernel with mode-specific wrappers |
| Simulation technique | Event-driven, semi-Markov possession model |
| Player evaluation | Era-normalized, role-specific statistical profiles |
| Shot generation | Conditional shot selection and defensive response |
| Lineup chemistry | Continuous, context-dependent interactions |
| Defensive strategy | Matchup-dependent coverage and help decisions |
| Randomness | Existing seeded `sfc32` infrastructure |
| Full-game simulation | Clock-driven possessions with actual rotations |
| Final 24 | Specialized tactical decision tree using shared mechanics |
| Probability estimation | Stratified deterministic Monte Carlo with conditional evaluation |
| Calibration | Historical NBA replay, synthetic matchup testing and adversarial optimization |
| Runtime dependencies | Pure JavaScript, no external runtime ML |
| Performance target | <5ms for Final 24, <20ms for a seven-game series |

## The five highest-priority findings

1. **There is a confirmed mathematical bug in Dynasty v3 that makes replacement players incapable of scoring.**
2. Most existing player profiles lack the underlying statistics required for realistic simulation.
3. The existing engine conflates possession initiation, shot creation and shot finishing.
4. Team composition penalties currently affect several outcomes simultaneously, sometimes in unrealistic directions.
5. Final 24 requires explicit clock and continuation-value modeling. Running an ordinary Dynasty possession 100 times would produce misleading win probabilities.

The rest of this report explains how to address these problems without changing the existing game rules.

---

# 0. Audit of the existing HoopDuel engines

Before designing the replacement architecture, I inspected the existing implementation.

I found the newer four-channel Dynasty engine in the local project. The GitHub branches available to me contained earlier implementations, so the following Dynasty analysis refers to the **local v3 implementation**, rather than an assumption about what is currently deployed.

### Relevant source files inspected

Local project root at the time of inspection was `C:\Users\jiayu\Documents\Codex\2026-12-29\new-chat-5\work\hoopduel`. The following links are relative to the project's `docs` directory.

| File | Responsibility |
|---|---|
| [gameEngine.js](../shared/gameEngine.js) | Legacy Live Draft simulation |
| [dynastyV3Engine.js](../shared/dynastyV3Engine.js) | Four-channel possession simulation |
| [dynastyV3Profile.js](../shared/dynastyV3Profile.js) | Player profiles and lineup evaluation |
| [dynastyRun30.js](../server/dynastyRun30.js) | Series orchestration and persistent state |
| [dynastyChapters.js](../server/dynastyChapters.js) | Historical player catalogue |
| [soak-dynasty-v3.mjs](../scripts/soak-dynasty-v3.mjs) | Cap-curve and card comparison |
| [soak-dynasty-difficulty.mjs](../scripts/soak-dynasty-difficulty.mjs) | Dynasty difficulty targets through the real run flow |

## 0.1 Actual simulation test results

I performed two read-only experiments using the existing engine, with Node's filesystem permissions restricted to reading. No test files or simulation outputs were saved during testing.

### Experiment A — Controlled mirror matchup

Both teams used identical players.

- Derrick White
- Klay Thompson
- LeBron James
- Kevin Love
- Al Horford

Both used Switch coverage, identical hierarchy settings and neutral venue conditions. Wear was reset between games to isolate the possession model.

I ran **1,000 batches of seven games**, totaling 7,000 games.

| Metric | Observed result | NBA reference or expected behavior |
|---|---:|---:|
| Team PPG | **82.69** | Approximately 114 |
| Rim FG% | **48.37%** | Approximately 65–70% |
| Mid FG% | **36.35%** | Approximately 42–45% |
| 3PT% | **29.73%** | Approximately 36–37% |
| Replacement bench PPG | **0.00** | Positive contribution |
| OT frequency | 2.83% | Requires broader calibration |
| Seven-game runtime, median | 2.84ms | <20ms |
| Seven-game runtime, P95 | 6.38ms | <20ms |
| Seven-game runtime, P99 | 11.81ms | <20ms |

These are measurements of the existing kernel on this machine, excluding UI rendering, network operations and the surrounding series workflow.

The speed result is encouraging. There is computational room to implement substantially better basketball mechanics.

### Experiment B — Generated Dynasty boards

I tested 90 generated daily boards using their five $3 players against the generated first-round opponents, with 40 independent seeds per board.

| Metric | Result |
|---|---:|
| Boards | 90 |
| Games | 3,600 |
| Team performances | 7,200 |
| Mean team score | 76.90 |
| Replacement field-goal attempts | 86,296 |
| Replacement field goals made | **0** |
| Replacement points | **0** |

These were isolated engine tests without the usual round difficulty adjustment. They establish a mechanical problem independently of the difficulty curve.

## 0.2 Confirmed replacement-player bug

Inside `dynastyV3Engine.js`, the replacement player profiles lack initialized `fatigue` and `foulWear` properties.

The engine subsequently calculates:

```javascript
wearPenalty =
    actor.fatigue * 0.0095
  + actor.foulWear * 0.0065
```

For a replacement player, this produces `NaN`.

That invalid number propagates into the shooting probability. A comparison such as `rng() < NaN` always evaluates to false.

This explains why every replacement field goal and free throw in the observed sample missed.

**Priority: P0.** All numerical simulation inputs should have validated finite values before entering the possession resolver.

## 0.3 The player data problem

I inspected the current statistical availability in the local player catalogue.

| Statistical field | Available in 362 base players | Available in 540 Dynasty catalogue entries |
|---|---:|---:|
| Usage rate | 0 | 148 |
| Three-point attempts | 0 | 148 |
| Minutes per game | 0 | 159 |
| Field-goal attempts (`fga`) | 0 | 0 |
| Free-throw attempts (`fta`) | 0 | 0 |
| Turnovers | — | 148 |
| Effective FG% | — | 148 |
| True shooting | — | 159 |

The 540 catalogue entries include historical variants and therefore do not represent 540 unique individuals.

The current engine frequently reconstructs missing statistics from points, assists and ratings.

For example, its fallback usage calculation is approximately:

$$
USG=16+0.56(PPG)+0.55(APG)
$$

The following are actual derived profiles from the base player catalogue.

| Player | Stored PPG | Estimated usage |
|---|---:|---:|
| Derrick White | 12.9 | 25.53% |
| Klay Thompson | 19.3 | 28.07% |
| LeBron James | 27.1 | 35.25% |
| Kevin Love | 16.5 | 26.51% |
| Al Horford | 12.9 | 23.78% |

These estimates make several complementary players behave like primary offensive options.

They also distort normal lineup evaluation.

The controlled test produced 11.62 PPG for White and 27.17 PPG for LeBron. I did not reproduce their previously reported 28 and 48 PPG averages under these conditions. That discrepancy should be investigated against the exact roster, version, hierarchy, boosts and series state that generated those results.

## 0.4 Other mechanical problems

| Severity | Existing behavior | Basketball consequence |
|---|---|---|
| P0 | Replacement shooting probabilities become `NaN` | Entire bench incapable of scoring |
| P0 | A tentative zone determines defensive adjustments, followed by a second independent zone draw | Rim-defense penalties can affect three-pointers |
| P0 | Rebounds can occur when any FT in a sequence misses | A missed first FT followed by a made second FT can generate another possession |
| P1 | Blocks are resolved separately before a shooting percentage already based on recorded FG% | Potential double-counting of shot suppression |
| P1 | The same actor usually initiates and finishes the possession | Limited representation of playmaking |
| P1 | Assists are assigned retrospectively | Passing ability has insufficient causal influence |
| P1 | Starter lineup fit is reused during bench stints | Spacing and creation can reflect players sitting on the bench |
| P1 | Usage Clash applies both general and specific penalties | Excessive punishment for some superstar combinations |
| P1 | Missing a defensive rim anchor lowers the team's own rim FG% | Defensive weakness leaks into offensive finishing |
| P1 | Only one ordinary second-chance continuation is allowed | Distorted rebounding value |
| P1 | Overtime does not process ordinary offensive-rebound continuations | Different basketball mechanics during OT |
| P2 | Fixed rotation fractions determine minutes | Player opportunity depends excessively on array position |
| P2 | Legacy Live Draft generates team scores before player boxes and play-by-play | Individual statistics can become disconnected from the underlying basketball |

For example, the current default Usage Clash penalty can independently subtract:

$$
1.5(0.0145)+0.044=0.06575
$$

That is a **6.575 percentage-point shooting penalty** before other defensive, fatigue and lineup adjustments, alongside an additional turnover penalty.

That is substantial enough to overwhelm legitimate player quality.

### Overall assessment

The Dynasty v3 implementation already contains several valuable foundations.

- Deterministic RNG.
- Per-possession scoring.
- Shooting zones.
- Individual box scores.
- Offensive rebounding.
- Tactical coverages.
- Existing hierarchy and rotation configuration.
- Post-Game 2 analysis.
- Separate series orchestration.

These are worth preserving.

The simulation mathematics and player data deserve the largest investment.

---

# 1. Architecture verdict

## 1.1 What established basketball simulators teach us

There are several useful precedents. Their publicly documented behavior should be distinguished from proprietary implementation details that cannot be independently inspected.

| Simulator | Publicly observable architecture | Lesson for HoopDuel |
|---|---|---|
| **Basketball GM** | Open-source possession loop, clock management, on-court ratings, synergy, individual statistics and event handling | Strong reference for separating game state from possession resolution |
| **Draft Day Sports Pro Basketball** | Player tendencies, individual strengths and weaknesses, lineup construction and tactical coaching | Represent player behavior through multiple characteristics |
| **NBA 2K SimCast** | Simulated games with coaching control, substitutions and representations of individual actions | Separate the authoritative simulation from its visual presentation |
| **Strat-O-Matic** | Individual player cards, action cards and conditional shooting rules | Make interactions traceable and explainable |
| **APBA Basketball** | Player-specific outcome tables, action resolution and rebound comparisons | Explicit conditional probability tables remain useful |
| **WhatIfSports** | Possession rates, player-specific event probabilities, matchup adjustments, fatigue and era normalization | Closest direct precedent for HoopDuel's statistical requirements |
| **Academic EPV models** | Continuous and discrete basketball states with transitions and expected future possession value | Best theoretical foundation for Final 24 |

Basketball GM's source explicitly runs possession simulations and updates team characteristics and clock information. WhatIfSports separately describes normal possessions and specialized situations such as putbacks and late-game scenarios. [Basketball GM source](https://github.com/zengm-games/zengm/blob/master/src/worker/core/GameSim.basketball/index.ts) [WhatIfSports SimEngine](https://support.whatifsports.com/hc/en-us/articles/32805493778459-How-does-the-SimLeague-Basketball-SimEngine-work)

Draft Day Sports and NBA 2K demonstrate the value of player tendencies and coaching control, although their exact probability engines are proprietary. [Draft Day Sports](https://wolverinestudios.com/games/draft-day-sports-pro-basketball/) [SimCast Live](https://www.sportsgamersonline.com/games/basketball/nba-2k16-myleague-and-mygm-details/3/)

Strat-O-Matic and documented alternative APBA rules demonstrate how conditional outcomes can remain understandable without complex physical simulation. [Strat-O-Matic](https://www.strat-o-matic.com/announcements/new-super-advanced-3-point-shot-ratings/) [APBA alternate rules](https://www.mikeburger.com/apbahoops/Rules.pdf#page=1)

The academic foundation comes from Cervone and colleagues' expected possession value research, which models basketball as a combination of evolving spatial states and discrete basketball events. [Cervone et al.](https://arxiv.org/abs/1408.0777)

## 1.2 Unified kernel vs separate engines

| Criterion | Separate engines | Unified kernel |
|---|---|---|
| Initial implementation speed | Faster | Moderate |
| Long-term maintenance | Poor | Excellent |
| Consistency across modes | Weak | Excellent |
| Player data reuse | Partial | Complete |
| Calibration effort | Repeated | Shared |
| Tactical flexibility | High | High with proper boundaries |
| Bug surface | Larger | Smaller |
| Final 24 specialization | Easy | Easy with a dedicated controller |
| Regression testing | Repeated | Shared fixtures |
| Recommended | No | **Yes** |

### Proposed module boundaries

```mermaid
flowchart TD
    A[Public NBA data] --> B[Offline profile compiler]
    B --> C[Versioned player profiles]

    C --> D[Lineup and matchup compiler]

    E[Live Draft controller] --> H[Full-game controller]
    F[Dynasty controller] --> H
    G[Final 24 controller] --> I[Clutch decision tree]

    D --> J[Shared possession kernel]
    H --> J
    I --> J

    J --> K[Action and coverage]
    J --> L[Shot and foul resolution]
    J --> M[Rebound and turnover resolution]

    K --> N[Authoritative event stream]
    L --> N
    M --> N

    N --> O[Box scores and play-by-play]
    N --> P[Series outcomes]
    N --> Q[Probability and diagnostics]
```

### Proposed responsibilities

These are conceptual module boundaries for a future implementation. No implementation files have been created.

| Module | Responsibility |
|---|---|
| `profileCompiler` | Statistical normalization, shrinkage, derived skills |
| `lineupCompiler` | Spacing, role allocation, matchup assignments |
| `rng` | Seeded randomness and reproducibility |
| `actionResolver` | Primary action, initiation and passing |
| `coverageResolver` | Defensive response, switches, doubles and help |
| `shotResolver` | Shot quality, zone selection and shooting outcome |
| `foulResolver` | Shooting fouls, bonus, FT sequences |
| `reboundResolver` | Rebound ownership and second chances |
| `clockRules` | Legal time consumption and expiration |
| `eventReducer` | Authoritative scores, statistics and event records |
| `gameController` | Periods, rotations, Closing 5 and overtime |
| `seriesController` | Game sequencing and existing series decisions |
| `clutchController` | Final 24 role assignment, tactical tree and evaluation |
| `diagnostics` | Explanation of observed basketball causes |

The kernel should have no knowledge of draft prices, acquisition mechanics, leaderboard rules, daily attempts or playoff progression.

Those are responsibilities of existing mode controllers.

## 1.3 What each mode should own

| Function | Live Draft | Dynasty | Final 24 |
|---|:---:|:---:|:---:|
| Shared player skills | ✓ | ✓ | ✓ |
| Shot resolution | ✓ | ✓ | ✓ |
| Defensive interactions | ✓ | ✓ | ✓ |
| Passing and turnovers | ✓ | ✓ | ✓ |
| Rebounding | ✓ | ✓ | ✓ |
| Rotations | ✓ | ✓ | — |
| Closing 5 | ✓ | ✓ | Fixed five |
| Series state | ✓ | ✓ | — |
| Existing Coaches and Systems | — | ✓ | — |
| Existing Post-Game 2 decisions | — | ✓ | — |
| Recall eligibility and locks | — | — | ✓ |
| Explicit play call | Existing gameplan | Existing strategy | ✓ |
| 100-trial probability evaluation | — | — | ✓ |

## 1.4 Why Final 24 needs its own controller

An ordinary full-game possession resolver can abstract some timing details because errors average across many possessions.

A single 24-second situation is much less forgiving.

| Situation | Why a generic possession fails | Required handling |
|---|---|---|
| Inbound | Assumes immediate ball control | Inbound denial, five-second violation and legal clock start |
| Matchup hunting | Assumes a fixed defender | Attempt to force a switch, consuming time |
| Help defense | Applies average team defense | Identify the actual helper and exposed receiver |
| Intentional foul | Treats every foul as a shooting foul | Score, clock, possession and bonus-dependent decisions |
| Foul while up three | Ordinary defense can surrender an unnecessary tying three | Specialized late-game defensive policy where applicable |
| Early attempt | Treats a made shot as victory | Account for remaining opposition time |
| Offensive rebound | Automatically generates another attempt | Check recovery time and legal release window |
| Expiring clock | Generic possession finishes naturally | Forced release or clock expiration |
| Late FT miss | Ordinary rebound calculation | Last-attempt eligibility and remaining time |
| Tie | Can be treated as half a win indiscriminately | Evaluate overtime or continuation probability |

NBA clock rules are particularly important. When a change of possession occurs with 24 seconds or less remaining, the shot clock ordinarily becomes inactive, subject to applicable reset conditions. Offensive rebounds after eligible rim contact use the 14-second reset rules. [NBA Rule 7](https://official.nba.com/rule-no-7-24-second-clock/)

Therefore, Final 24 should track **game clock and shot clock independently**, even when they initially appear equivalent.

---

# 2. Core simulation mathematics

Throughout this section:

- **Published evidence** identifies established analytics findings.
- **Proposed parameters** are initial engineering values for calibration.
- All probabilities are expressed as decimals unless displayed as percentages.
- Numeric adjustments expressed in percentage points are not multiplicative percentages.

The proposed coefficients below are starting hypotheses. They have not been fitted to HoopDuel's complete historical dataset.

## 2.1 Build around the Four Factors

Dean Oliver's Four Factors provide an excellent accounting framework.

| Factor | Conventional importance | Engine mechanism |
|---|---:|---|
| Shooting efficiency | 40% | Shot mix and conversion |
| Turnovers | 25% | Possession loss |
| Rebounding | 20% | Additional opportunities |
| Free throws | 15% | Foul generation and conversion |

The familiar weights are useful historical heuristics. The simulator should generate the four outcomes individually and measure their resulting contribution. [Four Factors](https://www.basketball-reference.com/about/factors.html)

### Core statistical identities

$$
eFG\%=\frac{FGM+0.5(3PM)}{FGA}
$$

$$
TOV\%=\frac{TOV}{FGA+0.44FTA+TOV}
$$

$$
ORB\%=\frac{ORB}{ORB+OppDRB}
$$

$$
FTr=\frac{FTA}{FGA}
$$

$$
TS\%=\frac{PTS}{2(FGA+0.44FTA)}
$$

The engine should track actual possession boundaries. The conventional `0.44` estimator is useful when analyzing historical box scores, while generated possessions can be counted directly.

## 2.2 Use probabilities in log-odds space

The existing engine predominantly adds percentage-point adjustments.

This becomes dangerous when numerous bonuses stack.

Instead, estimate the baseline probability and apply most contextual adjustments to its log odds.

$$
\operatorname{logit}(p)=\ln\left(\frac{p}{1-p}\right)
$$

$$
\sigma(x)=\frac{1}{1+e^{-x}}
$$

For a shot:

$$
P(\text{make})=
\sigma\left(
\operatorname{logit}(p_{base})
+\Delta_{creation}
+\Delta_{contest}
+\Delta_{spacing}
+\Delta_{fatigue}
\right)
$$

This naturally limits extreme probabilities.

For shot-zone selection, use a softmax distribution.

$$
P(z)=\frac{e^{s_z}}{\sum_k e^{s_k}}
$$

Where:

$$
s_z=\log(q_{player,z})+
A_{play,z}+D_{coverage,z}+L_{lineup,z}
$$

A player's natural shot distribution remains the starting point.

### Example

Suppose a player's baseline shot distribution is:

| Zone | Probability |
|---|---:|
| Rim | 32% |
| Midrange | 28% |
| Three | 40% |

An opponent using deep Drop against a strong pull-up shooter might produce:

| Zone | Adjusted probability |
|---|---:|
| Rim | 25% |
| Midrange | 30% |
| Three | 45% |

The engine draws the final shot zone once, then resolves the actual contest at that location.

This directly addresses the current double-zone-draw problem.

---

# 3. Player usage, creation and superstar compatibility

## 3.1 Separate three types of offensive involvement

This is arguably the most important improvement for individual scoring realism.

A player can:

1. Initiate the possession.
2. Create the advantage.
3. Finish the possession.

These roles frequently belong to different players.

| Player archetype | Initiation | Creation | Finishing | Off-ball value |
|---|---|---|---|---|
| LeBron James | Elite | Elite | Elite | High |
| Stephen Curry | Elite | Elite | Elite | Exceptional |
| Klay Thompson | Low | Moderate | High | Exceptional |
| Reggie Miller | Low | Moderate | High | Exceptional |
| Nikola Jokić | Elite | Elite | Elite | High |
| Derrick White | Moderate | Moderate | Moderate | High |
| Traditional rim-running center | Low | Low | High near rim | Screen/roll dependent |

These are illustrative archetype assessments, not proposed final player ratings.

Choosing the highest-usage player as the shooter before simulating the possession removes much of what makes these players different.

## 3.2 Establish realistic possession demand

Estimate natural possession-ending usage from actual player-season statistics.

$$
USG_i=
\frac{(FGA_i+0.44FTA_i+TOV_i)(TmMP/5)}
{MP_i(TmFGA+0.44TmFTA+TmTOV)}
$$

Create separate normalized distributions for initiating and finishing.

A proposed first-pass initiation weight is:

$$
H_i=
0.40C_i+
0.30P_i+
0.20B_i+
0.10R_i
$$

Where each variable is scaled from zero to one.

- $C$: self-creation.
- $P$: passing and offensive orchestration.
- $B$: ball security.
- $R$: rim pressure.

Then:

$$
P(\text{handler}=i)=
\frac{e^{3H_i+b_i}}{\sum_j e^{3H_j+b_j}}
$$

The existing primary and secondary hierarchy choices affect $b_i$.

Suggested initial biases:

| Role | Log-weight adjustment |
|---|---:|
| Primary option | +0.25 to +0.45 |
| Secondary option | +0.08 to +0.20 |
| Other | 0 |
| Existing heliocentric strategy | Additional +0.10 to +0.25 |

The eventual shooter should depend on the action, defensive response, pass selection and finishing opportunities.

## 3.3 Usage–efficiency skill curves

### Research basis

Dean Oliver's skill curve proposes that increasing a player's offensive workload can reduce efficiency.

Brian Skinner's *The Price of Anarchy in Basketball* formalizes this as an allocation problem and illustrates it using Ray Allen's career shot share and efficiency. Skinner also highlights the difficulty of identifying a universal relationship from historical statistics. [Skinner](https://arxiv.org/pdf/0908.1801#page=1)

Goldman and Rao's 2011 Sloan research found meaningful variation in usage curves. Higher-usage creators tended to have flatter curves, while players relying on favorable opportunities had greater difficulty generating additional efficient attempts. [Goldman & Rao](https://citeseerx.ist.psu.edu/document?doi=8dad63531278121f766cffd41367ab33019780f2&repid=rep1&type=pdf#page=8)

This is exactly the distinction HoopDuel needs.

### Proposed mathematical model

Let:

- $u_i$ = expected current workload.
- $u_i^*$ = natural sustainable workload.
- $C_i$ = creation ability.
- $x_i=\max(0,u_i-u_i^*)$.

Define:

$$
\Delta TS_i=
-\min\left(
0.12,
(0.45-0.30C_i)x_i+
(1.2-0.7C_i)x_i^2
\right)
$$

This is a proposed smooth calibration curve.

### Illustrative consequences

| Extra usage | Elite creator $C=1$ | Limited creator $C=0$ |
|---|---:|---:|
| +0 percentage points | 0.0 pp | 0.0 pp |
| +5 pp | −0.88 pp | −2.55 pp |
| +10 pp | −2.00 pp | −5.70 pp |
| +15 pp | −3.38 pp | −9.45 pp |
| +20 pp | −5.00 pp | −12.00 pp |

The effect should be translated into contested attempts, poorer shot distribution and additional turnovers through calibrated branch probabilities.

Do not subtract the full TS penalty again after implementing those mechanisms.

### Why this matters

A player such as Derrick White receiving additional touches should generally generate:

- More passing possessions.
- Some additional attempts.
- More difficult self-created shots.
- Slightly increased turnover exposure.
- Reduced marginal scoring efficiency.

He should not automatically become a high-volume superstar because a roster lacks another primary option.

## 3.4 Usage Clash should depend on portability

Ben Taylor's work on spacing and off-ball scoring makes an important distinction between players who require possession to contribute and players who improve an offense while another star handles the ball. [Thinking Basketball on spacing](https://thinkingbasketball.net/2016/07/12/from-the-vault-exploring-the-spacing-effect/) [Reggie Miller](https://thinkingbasketball.net/2018/01/18/backpicks-goat-29-reggie-miller/) [Kevin Durant](https://thinkingbasketball.net/2018/03/05/backpicks-goat-26-kevin-durant/)

A simple count of players exceeding 28% usage cannot capture this.

Define:

$$
d_i=
\operatorname{clamp}
\left(\frac{u_i^*-0.22}{0.13},0,1\right)
$$

$$
b_i=d_i(1-O_i)
$$

Where $O_i$ is off-ball portability, incorporating:

- Catch-and-shoot threat.
- Assisted scoring.
- Cutting.
- Screening.
- Quick passing.
- Relocation ability where defensible data exists.

A proposed lineup conflict measure is:

$$
K=
\min\left(
1,
\frac{\max(0,\sum_i b_i-1.1)^2}{2.25}
\right)
$$

Translate conflict into offensive behavior:

$$
\Delta P(TOV)=0.020K
$$

$$
\Delta P(\text{late-clock action})=0.10K
$$

$$
\Delta P(\text{successful extra pass})=-0.08K
$$

These are maximum proposed changes.

### Expected behavior

| Lineup construction | Expected conflict |
|---|---|
| One primary creator + four complementary players | Very low |
| Two creators + shooters + defensive center | Low |
| Curry + Durant + Klay | Low despite high scoring capacity |
| Three ball-dominant creators with weak shooting | High |
| Five isolation-dependent scorers | Very high |
| Five interchangeable passers and shooters | Low, but may lack rim pressure |

The existing Usage Clash concept remains intact. Its mathematical expression becomes more sensitive to how players actually coexist.

---

# 4. Floor spacing and gravity

## 4.1 Gravity is more than three-point percentage

The NBA's tracking-based gravity research measures the defensive attention players attract relative to expected positioning. Second Spectrum's shot-quality approach also considers defender proximity, shooter movement and spatial context. [NBA gravity](https://www.nba.com/news/intro-to-gravity-stat-nba-2025) [Quantified Shot Quality](https://www.nbastuffer.com/analytics101/quantified-shot-quality-qsq/)

HoopDuel cannot obtain equivalent tracking coverage for every historical player.

It can construct a defensible statistical proxy.

### Proposed perimeter gravity

$$
G_i=
0.35V_i+
0.30A_i+
0.20M_i+
0.15Q_i
$$

Where:

- $V_i$: era-adjusted three-point volume.
- $A_i$: stabilized shooting accuracy.
- $M_i$: off-ball movement or assisted perimeter scoring proxy.
- $Q_i$: shooting versatility, including pull-up threat.

Each component is normalized to $[0,1]$.

A 40% shooter taking half an attempt per game should not automatically create more gravity than a 37% shooter taking nine.

Preserve a separate interior gravity characteristic. Shaquille O'Neal may restrict perimeter spacing while creating enormous interior defensive pressure.

## 4.2 Nonlinear spacing cliffs

There is sound basketball reasoning for nonlinear interaction effects, but insufficient public evidence to establish a universal numerical penalty for exactly two non-shooters.

The following is a proposed calibration surface.

First calculate each player's susceptibility to being ignored.

$$
s_i=\operatorname{clamp}
\left(\frac{0.55-G_i}{0.40},0,1\right)
$$

Then:

$$
N_{\text{eff}}=\sum_{i=1}^{5}s_i
$$

A player can therefore contribute 0.25, 0.6 or 1.0 effective non-shooters.

Use the following piecewise curve, interpolating between integers.

| Effective non-shooters | Extra help probability | Rim FG change | Rim attempt share change | TOV probability change |
|---:|---:|---:|---:|---:|
| 0 | −4 pp | +1.5 pp | +2 pp | −0.5 pp |
| 1 | 0 | 0 | 0 | 0 |
| 2 | +12 pp | −4 pp | −5 pp | +1.2 pp |
| 3 | +23 pp | −8 pp | −9 pp | +2.7 pp |
| 4 | +31 pp | −12 pp | −13 pp | +4.5 pp |
| 5 | +36 pp | −15 pp | −16 pp | +6.0 pp |

These are **proposed aggregate effects for comparable drive-heavy lineups**, rather than effects to stack independently on every shot.

A legitimate screener, cutter or roll threat can consume a defender and mitigate the effective congestion during that action.

```javascript
function spacingContext(lineup, action) {
  let congestion = 0

  for (const player of lineup) {
    const sag = clamp(
      (0.55 - player.gravity) / 0.40,
      0, 1
    )

    const occupiedDefender =
      player.id === action.screenerId
      && action.screenEngaged

    congestion += sag * (occupiedDefender ? 0.50 : 1)
  }

  return interpolateSpacingCurve(congestion)
}
```

## 4.3 Model the actual helper

For each defender away from the ball:

$$
P(\text{help}_j)=
\sigma\left(
-1.8+
2.0(1-G_{\text{assignment}})
+1.2R_{\text{driver}}
+0.7H_j+
C_{\text{coverage}}
\right)
$$

Where $H_j$ is help-defense ability.

When a defender helps:

1. Rim conversion becomes more difficult.
2. A passing lane may open.
3. An outside teammate may become available.
4. The recovering defender's speed affects the subsequent contest.
5. Defensive rebounding position may deteriorate.

This is the mechanism that makes excellent passers valuable.

It also makes double-teaming a calculated risk.

### Example

A strong driver attacks the basket against Ben Wallace.

**With four credible shooters**

- Wallace must weigh rim protection against leaving his assignment.
- A skilled passer can generate an open shot.
- The perimeter defender must recover.

**With two non-shooters**

- Detroit can load the paint earlier.
- A defender can leave a weak shooter.
- The driver faces a more difficult finishing window.
- The available kick-out may offer little improvement.

This same mechanism supports both full games and Final 24 diagnostics.

---

# 5. Five offensive flaws with real mechanical consequences

The flaw labels should summarize underlying statistical behavior.

| Flaw | Underlying mechanics | Proposed conditional impact | Potential mitigation |
|---|---|---|---|
| **Non-shooter** | Low gravity, early defensive help | Through spacing curve | Screening, cutting, rolling |
| **Can't create** | Poor self-generated shot quality | +3–8 pp TOV, −4–10 pp self-created FG | Pair with a primary creator |
| **Tunnel vision** | Poor response to pressure and doubles | −15–30 pp successful kick-out, +3–7 pp TOV under pressure | Reduce initiation responsibility |
| **No rim pressure** | Limited penetration and defensive collapse | Lower rim share, fewer shooting fouls, fewer open kick-outs | Use a credible driving or rolling threat |
| **Shaky FT%** | Low free-throw conversion | Direct use of stabilized FT% | Alter who receives the ball late |

These proposed ranges apply only when the relevant action occurs.

## 5.1 Can't create

$$
F_{\text{forced}}=
(1-C_{\text{handler}})
(1-C_{\text{support}})
D_{\text{pressure}}
$$

$$
P(TOV)'=P(TOV)+0.07F_{\text{forced}}
$$

$$
P(\text{bailout})'=P(\text{bailout})+0.24F_{\text{forced}}
$$

A weak creator standing in the corner should experience little penalty.

The same player facing a switch and needing to manufacture a shot with three seconds left should struggle.

## 5.2 Tunnel vision

$$
P(\text{kick-out})=
\sigma(
-0.4+
2.2P_i+
1.1V_{\text{open}}
-1.8T_i
)
$$

Where:

- $P_i$ represents passing quality.
- $V_{\text{open}}$ represents the value of the open teammate.
- $T_i$ represents tunnel vision.

A highly skilled downhill attacker with poor passing can still be excellent against single coverage.

Blitzing becomes a credible countermeasure.

## 5.3 No rim pressure

The absence of rim pressure should primarily alter defensive positioning.

Define:

$$
R_{\text{team}}=
0.45R_{\text{handler}}+
0.30R_{\text{roller}}+
0.25\max(R_{\text{other}})
$$

Low values reduce:

- Successful penetration.
- Help-defense commitment.
- Shooting-foul opportunities.
- Uncontested catch-and-shoot opportunities.

This prevents five-shooter builds from generating unlimited open threes.

## 5.4 Shaky free throws

For two free throws:

$$
E[PTS]=2p_{FT}
$$

When trailing by one at the buzzer, assuming a 50% overtime chance and no live rebound:

$$
P(\text{win})=
p_{FT}^2+
2p_{FT}(1-p_{FT})(0.5)
$$

Which simplifies to:

$$
P(\text{win})=p_{FT}
$$

| FT shooter | Expected points from two FTs | Buzzer win probability |
|---|---:|---:|
| 50% | 1.00 | 50% |
| 60% | 1.20 | 60% |
| 75% | 1.50 | 75% |
| 90% | 1.80 | 90% |

The simulator should incorporate this naturally through individual free throws.

Intentional fouling must respect the existing game context, including legal away-from-play foul penalties. NBA rules can award a free throw plus retained possession for qualifying late-game fouls before an inbound is released. [NBA foul explanation](https://official.nba.com/explanation-of-away-from-the-play-foul-call-with-3-1-seconds-left-in-the-4th-quarter-of-game-6-between-the-celtics-and-hawks/)

---

# 6. Defensive coverage and historical defenses

## 6.1 Coverage should change the available basketball opportunities

Research using player tracking to identify NBA ball-screen coverages demonstrates that the effectiveness of switching and other approaches varies significantly by the players involved. [Sloan ball-screen analysis](https://websites.umich.edu/~wiensj/papers/SSAC2016.pdf#page=1)

This supports a matchup-dependent system.

### Proposed initial coverage adjustments

The following are conditional targets for relevant pick-and-roll actions against suitable defenders.

All values are percentage-point changes.

| Outcome | Drop with rim anchor | Switch with suitable defenders | Blitz before escape | Blitz after successful escape |
|---|---:|---:|---:|---:|
| Rim share | −7 | −2 | −4 | +5 |
| Mid share | +3 | +5 | +4 | −10 |
| Three share | +4 | −3 | 0 | +5 |
| Rim FG% | −5 | −1 | −3 | +5 |
| Mid FG% | +2 | −1 | −3 | +1 |
| Three FG% | +2 | −2 | −3 | +4 |
| TOV probability | −0.5 | +0.5 | +4.5 | −1 |
| Offensive rebound probability | −2 | +1 | +1 | +3 |
| Shooting-foul probability | −0.5 | 0 | +1 | +1.5 |

These should be treated as calibration targets for conditional branches, with the final effects scaled by personnel, action and contest.

## 6.2 Drop

Strengths:

- Protects the rim.
- Preserves defensive rebounding position.
- Limits direct rolling opportunities.
- Allows a slower center to remain near the basket.

Weaknesses:

- Pull-up three-point shooting.
- Floaters.
- Midrange creators.
- Screeners who can pop.

For example:

$$
\Delta FG_{3}=
0.012+
0.025P_{\text{pullup}}
-0.015N_{\text{navigation}}
$$

An elite pull-up shooter receives a more meaningful benefit than a reluctant shooter.

## 6.3 Switch

Switching should update actual defensive assignments.

Calculate a mismatch advantage:

$$
M=
0.35S_{\text{speed}}+
0.30S_{\text{size}}+
0.20S_{\text{strength}}+
0.15S_{\text{creation}}
$$

Each component represents an offensive advantage against the new defender.

A severe mismatch might produce:

- Additional 3–8 pp rim share.
- Additional 2–6 pp rim conversion.
- Additional 1–3 pp shooting-foul probability.

A defender capable of handling the switch should largely neutralize those changes.

A switching defense should also be vulnerable to offensive rebounding if its center has been pulled away from the basket.

## 6.4 Blitz

Blitz must contain two distinct phases.

```mermaid
flowchart TD
    A[Blitz initiated] --> B{Handler escapes pressure?}
    B -->|No| C[Turnover or forced shot]
    B -->|Yes| D[Short-roll reception]
    D --> E{Defense rotates}
    E -->|Protect rim| F[Perimeter kick-out]
    E -->|Stay attached| G[Roller attacks rim]
```

Calculate the escape probability using:

$$
P_{\text{escape}}=
\sigma(
0.2+
1.4B+
1.2P+
0.9SR-
1.5D-
1.1T
)
$$

Where:

- $B$: ball security.
- $P$: passing vision.
- $SR$: short-roll playmaking.
- $D$: trapping quality.
- $T$: tunnel vision.

This creates a natural matchup cycle.

| Offense | Usually effective defensive response | Risk |
|---|---|---|
| Rim-running PnR | Drop | Pull-up shooting |
| Elite pull-up creator | Switch or Blitz | Mismatch or escape |
| Poor passing isolation scorer | Blitz | Weak-side openings |
| Elite short-roll passing | Switch | Size mismatch |
| Five-out shooting | Switch | Interior matchup and rebounding |
| Interior size advantage | Drop with strong anchor | Shooting and movement |

No coverage should be universally optimal.

## 6.5 Historical defenses

Represent historical defenses through team-level tendencies and player-specific abilities.

For an opponent such as the 2003–04 Pistons, the engine should compile:

- Actual defensive personnel.
- Era-relative defensive efficiency.
- Opponent shooting distribution.
- Rim protection.
- Forced turnover rates.
- Defensive rebounding.
- Foul discipline.
- Available evidence about defensive assignments and help tendencies.

An illustrative compiled profile might contain:

```javascript
{
  rimProtection: 0.94,
  perimeterContainment: 0.84,
  helpDiscipline: 0.90,
  recovery: 0.82,
  defensiveRebounding: 0.80,
  foulDiscipline: 0.76,
  switchVersatility: 0.72
}
```

Those numbers illustrate the schema only. They are not measured ratings for Detroit.

Avoid hardcoding outcomes such as:

```javascript
if (opponent === "2004 Pistons") {
  winProbability -= 0.12
}
```

A historical defense should be formidable because of the chances it prevents and the pressure it generates.

---

# 7. Cross-era normalization

## 7.1 The problem with comparing raw statistics

NBA environments differ dramatically.

| Season | Pace | Team PPG | Team 3PA |
|---|---:|---:|---:|
| 1985–86 | 102.1 | 110.2 | 3.3 |
| 1995–96 | 91.8 | 99.5 | 16.0 |
| 2023–24 | 98.5 | 114.2 | 35.1 |

The 1980s were often faster than the modern NBA. The slower period was particularly pronounced in the late 1990s and early 2000s. [1985–86](https://www.basketball-reference.com/tools/share.fcgi?cf=1987&id=evxUa) [1995–96](https://www.basketball-reference.com/tools/share.fcgi?cf=1987&id=L9obe) [Basketball-Reference league averages](https://www.basketball-reference.com/leagues/NBA_stats_per_game.html)

The three-point line was introduced in 1979–80, shortened from 1994–95 and restored in 1997–98. Those rule differences require separate treatment. [NBA rule history](https://faq.sports-reference.com/portal/en/kb/articles/a-history-of-major-nba-rule-changes)

## 7.2 Use a common reference environment

I recommend a multi-season modern reference environment, initially using completed seasons from 2021–22 through 2024–25.

Use 2023–24 separately as the first reproducible calibration fixture because its aggregate benchmarks are straightforward.

This is an internal statistical reference and does not change existing Dynasty era modifiers or product rules.

## 7.3 Normalize counting statistics per 100 possessions

$$
Poss_i\approx MP_i\frac{Pace_{team}}{48}
$$

$$
Stat_{100}=100\frac{Stat_i}{Poss_i}
$$

Use this for:

- Points.
- Assists.
- Rebounds.
- Shot attempts.
- Steals.
- Blocks.
- Turnovers.
- Fouls.

Where reliable on-court possession counts exist, prefer them over the minutes-based approximation.

## 7.4 Relative true shooting

$$
rTS_i=TS_i-LgTS_{season}
$$

$$
TS_{translated}=TS_{reference}+\lambda rTS_i
$$

Suggested $\lambda=0.80$ to $1.00$, depending on sample reliability.

### Illustrative example

| Player | Actual TS% | League TS% | Relative TS% | Translated TS% |
|---|---:|---:|---:|---:|
| Historical superstar | 58% | 53% | +5 pp | 62.5% |
| Modern role player | 59% | 58% | +1 pp | 58.9% |

Assumes a 58% reference environment and $\lambda=0.9$.

The historical player remains a substantially better relative scorer.

The translated TS should constrain the final fitted profile. It should not create an extra efficiency bonus on top of an already translated shot chart.

## 7.5 Relative three-point shooting

Three-point percentage alone is highly unreliable at low volume.

Use a Bayesian shrinkage model:

$$
\hat p_3=
\frac{3PM+\kappa\mu}{3PA+\kappa}
$$

Where:

- $\mu$ is the expected shooting percentage for a similar role and era.
- $\kappa$ is prior strength.

Proposed initialization:

| Skill | Prior strength |
|---|---:|
| Three-point accuracy | 200–350 attempts |
| Free-throw accuracy | 75–150 attempts |
| Rim finishing | 100–200 attempts |
| Midrange shooting | 150–300 attempts |
| Turnover rate | 250–500 opportunities |
| Steal and block rates | 500–1,000 possessions |

These are calibration priors to test through season-to-season prediction.

For three-point volume, compare the player to similar players in his era.

$$
r3PAr=
\operatorname{logit}(\hat q_{3,i})-
\operatorname{logit}(q_{3,era,role})
$$

$$
q_{3,translated}=
\sigma(
\operatorname{logit}(q_{3,ref,role})
+\lambda_v r3PAr
)
$$

Use $\lambda_v$ around 0.55–0.85 for older players depending on evidence.

### Historical players with minimal three-point attempts

Estimate shooting potential using:

1. Actual three-point performance where available.
2. Free-throw percentage and volume.
3. Long two-point shooting where available.
4. Position and offensive role.
5. Adjacent seasons.
6. Era-relative shooting evidence.

A pre-three-point-era player should have unknown three-point capability until estimated.

Zero attempts and missing attempts must remain distinct.

## 7.6 Avoid the opposite error

Historical normalization should not automatically turn every Hall of Famer into an elite modern shooter.

A dominant interior center should retain:

- Exceptional finishing.
- Interior gravity.
- Rebounding.
- Physical matchup advantages.
- Potential perimeter-spacing limitations.

The objective is to preserve player identity while translating opportunity and relative skill.

## 7.7 Using RAPM, DARKO and EPM appropriately

Regularized adjusted plus-minus models estimate player impact while accounting for teammates and opponents. DARKO and EPM incorporate different statistical, contextual and predictive approaches. [Sill on adjusted plus-minus](https://assets-global.website-files.com/5f1af76ed86d6771ad48324b/65569855ac58151a326abbcd_SSAC10%20-%20Basketball_Sill.pdf#page=1) [DARKO](https://www.darko.app/about) [EPM](https://dunksandthrees.com/about/epm)

For HoopDuel, use these methodologies as inspiration for **offline estimation and validation**.

A simple offline regularized model is:

$$
\hat\beta=
\arg\min_\beta
\left[
\sum_s w_s(y_s-X_s\beta)^2+
\lambda\sum_i(\beta_i-\mu_i)^2
\right]
$$

Where:

- $s$ represents a lineup stint.
- $y_s$ is scoring differential per possession.
- $X_s$ indicates participating players.
- $\mu_i$ is a box-score-derived prior.

Use the residual information to estimate skills that ordinary box scores struggle to capture, especially defense.

Avoid adding an entire impact metric directly to scoring probabilities. A player's shooting, passing and turnover production would otherwise be counted repeatedly.

No paid proprietary player ratings or external runtime models are necessary.

---

# 8. Possession resolver blueprint

## 8.1 State structure

The kernel needs a small mutable working state.

```javascript
state = {
  period,
  gameClockTicks,
  shotClockTicks,
  scoreDiff,
  offenseId,
  defenseId,
  handlerId,
  passerId,
  shooterId,
  primaryDefenderId,
  helperId,
  action,
  coverage,
  phase,
  advantage,
  contest,
  teamFouls,
  bonus,
  reboundCount
}
```

Use integer time ticks, preferably hundredths of a second internally, with display rounding handled separately.

Precompile lineup and defensive matchup features whenever the on-court five changes.

## 8.2 Shared event sequence

```mermaid
flowchart TD
    A[Start possession] --> B[Select handler and action]
    B --> C[Resolve defense]
    C --> D{Create advantage?}
    D -->|Lost ball| E[Turnover]
    D -->|Pass| F[Select receiver]
    F --> C
    D -->|Attempt| G[Select shot zone]
    G --> H{Shot outcome}
    H -->|Foul| I[Free throws]
    H -->|Make| J[Score]
    H -->|Miss or block| K[Rebound]
    I -->|Final FT misses| K
    K -->|Offensive| L[Continuation]
    L --> C
    K -->|Defensive| M[Change possession]
    J --> M
    E --> M
```

## 8.3 Pseudocode

The following is design-level pseudocode rather than replacement project code.

```javascript
function resolvePossession(ctx, state, rng, events) {
  while (isLive(state)) {
    const action = chooseAction(ctx, state, rng)

    consumeLegalTime(state, action)

    if (clockExpiredBeforeRelease(state)) {
      return resolveExpiration(state, events)
    }

    const defense =
      resolveCoverage(ctx, state, action, rng)

    const decision =
      decideBasketballAction(ctx, state, defense, rng)

    if (decision.type === TURNOVER) {
      return recordTurnover(state, decision, events)
    }

    if (decision.type === PASS) {
      applyPass(state, decision, events)
      continue
    }

    if (decision.type === NON_SHOOTING_FOUL) {
      resolveFoulState(state, decision, rng, events)
      continue
    }

    const shot =
      constructShot(ctx, state, defense, decision)

    const outcome =
      resolveShot(shot, rng)

    recordShotOutcome(state, outcome, events)

    if (outcome.freeThrows > 0) {
      const ft =
        resolveFreeThrows(state, outcome, rng, events)

      if (!ft.lastAttemptIsLiveMiss) {
        return finishPossession(state)
      }
    } else if (outcome.made) {
      return finishPossession(state)
    }

    const rebound =
      resolveRebound(ctx, state, outcome, rng)

    recordRebound(state, rebound, events)

    if (rebound.defensive) {
      return finishPossession(state)
    }

    resumeAfterOffensiveRebound(state, rebound)
  }

  return finishPossession(state)
}
```

All branches must advance the clock, change a finite state or terminate.

An event-count watchdog should detect invalid loops during testing without silently changing legitimate basketball outcomes.

## 8.4 Shot outcomes should be mutually coherent

For a given zone and contest, distinguish:

- Clean made shot.
- Ordinary missed shot.
- Blocked shot.
- Missed shooting foul.
- Made basket with a foul.

One reasonable parameterization is:

$$
P(\text{clean make})=(1-f)p
$$

$$
P(\text{block})=(1-f)(1-p)b
$$

$$
P(\text{ordinary miss})=(1-f)(1-p)(1-b)
$$

$$
P(\text{and-one})=fa
$$

$$
P(\text{missed shooting foul})=f(1-a)
$$

Where $p$ is conditional conversion without the shooting-foul branch, $b$ is the share of eligible misses credited as blocks, and $a$ is the conditional and-one rate.

Fit these jointly against observed field goals, blocks, shooting fouls and free throws.

This prevents blocks from suppressing a player's historical FG% twice.

## 8.5 Rebounding

Estimate the probability of an offensive rebound:

$$
P(ORB)=
\sigma(
\operatorname{logit}(p_{ORB,zone})
+0.24Z_{OREB}
-0.22Z_{DREB}
+0.10Z_{size}
+\Delta_{position}
)
$$

The $Z$ variables are standardized lineup characteristics.

Then allocate the actual rebound to an eligible player using position-specific weights.

$$
w_i=
REB_i
\times Position_i
\times Proximity_i
\times Availability_i
$$

A shooter above the break should have a different rebound opportunity from a center already stationed around the rim.

Offensive rebounds should create a continuation with the same possession identifier.

The remaining time, player positioning and defensive recovery determine whether that continuation becomes:

- An immediate tip.
- A putback.
- A kick-out.
- A reset.

---

# 9. Final 24 — Specialized tactical simulation

This is where HoopDuel can deliver its most strategically expressive basketball simulation.

## 9.1 State-machine design

```mermaid
flowchart TD
    A[24.0 seconds remaining] --> B[Inbound]
    B --> C[Initiation]
    C --> D{Selected play}
    D --> E[Flare Screen 3]
    D --> F[PnR Attack]
    D --> G[ISO Clear-Out]

    E --> H[Defensive reaction]
    F --> H
    G --> H

    H --> I{Decision}
    I --> J[Shot]
    I --> K[Pass or counter]
    I --> L[Foul]
    I --> M[Turnover]

    K --> H
    J --> N{Outcome}
    N -->|Miss| O[Rebound]
    O -->|Offensive| P[Time-limited continuation]
    P --> H

    N -->|Make| Q[Evaluate remaining game]
    L --> Q
    M --> Q
    O -->|Defensive| Q
    Q --> R[Win probability]
```

The play remains the user's chosen play throughout the simulation. Internal reads and natural defensive counters are branches within that action.

No additional selectable plays are required.

## 9.2 Automatic five-player role assignment

Separate roster eligibility from basketball role assignment.

The existing `G/G/F/F/FLEX` legality should be validated first.

Then evaluate the 120 possible assignments of five players to five tactical roles.

$$
A^*=
\arg\max_{A\in S_5}
\left[
\sum_r w_rS_{A(r),r}
+\sum_{r,s}I_{r,s}
\right]
$$

This is small enough to solve exhaustively.

### Suggested role scoring

| Role | Weighted characteristics |
|---|---|
| Handler | 35% creation, 25% ball security, 25% passing, 15% rim pressure |
| Screener | 35% screening, 25% rolling, 20% physicality, 20% short-roll passing |
| Finisher | 35% relevant shooting, 25% separation, 25% finishing, 15% foul pressure |
| Inbounder | 45% passing, 30% security, 15% height, 10% decision quality |
| Spacer | 45% gravity, 30% catch-and-shoot, 15% relocation, 10% quick passing |

Adjust these weights for the selected play.

| Primary responsibility | Flare Screen 3 | PnR Attack | ISO Clear-Out |
|---|---|---|---|
| Handler | Deliver accurate pass | Create advantage | Primary creator |
| Screener | Free the shooter | Screen, roll or pop | Clear space or occupy help |
| Finisher | Target shooter | Roller or secondary receiver | Secondary scoring outlet |
| Inbounder | Initiate sequence | Initiate sequence | Initiate sequence |
| Spacer | Prevent extra help | Weak-side threat | Keep help away |

The assigned handler can finish his own ISO or PnR attack. Unique initial roles must not imply that only the player labeled Finisher is allowed to shoot.

The inbounder becomes an active participant once the ball enters play.

### Locked pair handling

| Locked pair | Key assignment considerations |
|---|---|
| G + F | Determine whether the guard can meaningfully initiate and the forward can provide spacing |
| G + C | Determine whether the center can screen, roll or pass against help |
| F + C | Identify a recalled creator and avoid assigning two interior-only players redundant roles |

There should be no automatic penalty for the locked pair itself.

Any disadvantage comes from the actual five-player tactical interaction.

Use canonical player IDs to break exact assignment ties. Reordering the same roster must not change the result.

## 9.3 Action-specific resolution

### Flare Screen 3

The sequence should evaluate:

1. Inbound accuracy.
2. Shooter movement.
3. Screen effectiveness.
4. Defender navigation.
5. Switching or help.
6. Catch window.
7. Pass quality.
8. Shot contest and release.

Initial separation model:

$$
P(\text{separation})=
\sigma(
-0.5+
1.3M+
1.0S+
0.6P-
1.3D-
0.8W
)
$$

Where:

- $M$: movement shooting.
- $S$: screen quality.
- $P$: passing quality.
- $D$: screen navigation.
- $W$: effective defensive switching.

A strong shooter with a poor screener should receive fewer clean attempts.

### PnR Attack

The sequence should determine:

1. Screen quality and defensive coverage.
2. Handler penetration.
3. Whether the big defender commits.
4. Roller availability.
5. Weak-side rotation.
6. Pass, pull-up, layup or foul.

The best PnR lineup can win through several different scoring avenues.

### ISO Clear-Out

Model:

- Primary defender containment.
- First-step advantage.
- Isolation creation.
- Help location.
- Remaining time.
- Passing willingness.

An isolation scorer against elite single coverage should still have a chance to generate a good shot, particularly if teammates discourage help.

## 9.4 Clock handling

Suggested initial timing distributions:

| Event | Typical consumed game time |
|---|---:|
| Inbound before legal touch | 0 seconds of game clock |
| Initial control and organization | 0.5–2.0s |
| Deliberate clock management | Context-dependent |
| Establish screen | 1.0–3.0s |
| Attempt matchup hunt | 1.5–3.5s |
| Drive initiation | 0.6–1.8s |
| Pass flight and catch | 0.3–0.9s |
| Catch-and-shoot release | 0.3–0.8s |
| Contested pull-up | 0.5–1.4s |
| Shot flight | 0.4–1.3s |
| Rebound recovery | 0.2–0.9s |
| Tip attempt | 0.1–0.3s |
| Controlled putback | 0.4–1.2s |

These are proposed simulation distributions. They should be calibrated from public play-by-play and available timing evidence.

Important special cases:

- A legal inbound must be released within five seconds.
- The game clock begins on the appropriate legal touch.
- A shot released before expiration can count after the horn.
- An unsuccessful shot whose rebound occurs after expiration creates no second chance.
- With extremely little time remaining, a tip or qualifying immediate lob finish may be legal when an ordinary controlled catch-and-shoot is not.

The NBA rulebook explicitly addresses minimum-time distinctions for late tips and controlled high-lob attempts. [NBA Rule 8](https://official.nba.com/rule-no-8-out-of-bounds-and-throw-in) [NBA rulebook](https://cdn.nba.com/manage/2026/01/Official-2025-26-NBA-Playing-Rules.pdf#page=70)

## 9.5 The most important Final 24 probability distinction

**Shot success probability and game win probability are different quantities.**

Consider two possessions.

| Outcome | Situation |
|---|---|
| A | Make a layup with 0.2 seconds left |
| B | Make the same layup with 8.5 seconds left |

Both score two points.

Possession B gives the opposition a substantially more meaningful opportunity to respond.

Research into NBA endgames specifically identifies how rebounds, fouls, overtime and subsequent possessions create differences between shot success and winning the game. [Decisions in the Basketball Endgame](https://www.mdpi.com/2073-4336/16/6/64) [Inpredictable](https://www.inpredictable.com/2015/02/updated-nba-win-probability-calculator.html)

### Recommended solution: continuation value

After the controlled possession finishes, evaluate:

$$
V(d,t,p,b)
$$

Where:

- $d$ = resulting score differential.
- $t$ = remaining game time.
- $p$ = possession ownership.
- $b$ = relevant bonus and foul state.

The continuation function can be an offline-calibrated lookup table.

At expiration:

$$
V(d,0)=
\begin{cases}
1 & d>0\\
P(OT\ win) & d=0\\
0 & d<0
\end{cases}
$$

For positive remaining time, estimate the likelihood of winning from historical possession states and the shared simulation mechanics.

This preserves the single-possession nature of Final 24 without requiring the user to play another possession.

### Proposed scoring examples

| Result of controlled possession | Evaluation |
|---|---|
| Made two at buzzer while down one | 100% terminal value |
| Miss at buzzer while down one | 0% terminal value |
| One successful FT to tie at expiration | OT probability |
| Made basket with several seconds remaining | Continuation value |
| Turnover with time remaining | Small possible recovery value |
| Offensive rebound with playable time | Continue controlled possession |

Whether Final 24 officially treats the end of the possession as an immediate puzzle result or seeks literal game win probability is an important specification detail to settle before implementation.

My recommendation is continuation value because the displayed result is called `Win Prob %`.

---

# 10. Making 100 deterministic simulations statistically fair

## 10.1 The problem with ordinary Monte Carlo

With 100 independent win/loss simulations:

$$
SE=\sqrt{\frac{p(1-p)}{100}}
$$

At $p=0.5$:

$$
SE=0.05
$$

A conventional approximate 95% interval spans almost ±10 percentage points.

That is a serious problem for a tactical puzzle.

A lineup with a true 54% chance could appear worse than a lineup with a true 49% chance simply because the samples were unfavorable.

Deterministic seeds make that discrepancy reproducible.

They do not eliminate sampling error.

## 10.2 Recommended approach

Preserve exactly 100 deterministic possession simulations and improve their statistical efficiency.

### A. Common random numbers

Each daily challenge receives the same underlying collection of scenario draws for comparable user submissions.

Conceptually:

```javascript
randomValue(
  challengeSeed,
  trialIndex,
  eventType,
  occurrenceIndex
)
```

Use separate random streams for:

- Inbounding.
- Screening.
- Defensive response.
- Passing.
- Shot conversion.
- Fouling.
- Rebounding.
- Timing.

Changing the lineup should change how it handles the scenarios.

It should not replace every scenario with a completely unrelated random set.

Keep any existing ranked seed authority and verification requirements intact.

### B. Stratified sampling

For each major random dimension, create 100 evenly distributed probability intervals and shuffle their pairing using seeded permutations.

$$
u_i=\frac{\pi(i)+\epsilon_i}{100}
$$

This ensures coverage of common and uncommon outcomes.

It reduces the likelihood that a player's results are dominated by an unusually favorable random sample.

### C. Conditional expectation

Where a branch can be evaluated mathematically, average its possible terminal outcomes.

For example:

$$
V_{\text{shot}}=
p_{\text{make}}V_{\text{make}}+
(1-p_{\text{make}})V_{\text{miss}}
$$

With offensive rebound continuation:

$$
V_{\text{miss}}=
p_{ORB}V_{\text{second chance}}
+
(1-p_{ORB})V_{\text{opponent possession}}
$$

This technique, commonly described as conditional Monte Carlo, can substantially reduce variance.

The simulations still determine whether an advantage was created, who received the ball, what shot was available and how the defense responded.

### Final calculation

$$
WinProb=
100\left(\frac1{100}\sum_{i=1}^{100}V_i\right)
$$

Round only at presentation.

```javascript
function evaluateFinal24(input) {
  const lineup = compileLineup(input)
  const roles = assignRoles(lineup, input.play)
  const scenarios = getDailyScenarios(input.seed)

  let totalValue = 0
  const diagnostics = createCounters()

  for (let i = 0; i < 100; i++) {
    const result = simulateClutchPossession(
      lineup,
      roles,
      scenarios[i]
    )

    totalValue += result.continuationValue

    collectDiagnostics(diagnostics, result)
  }

  return {
    winProb: Math.round(totalValue),
    takeaway: explainPrimaryCause(diagnostics)
  }
}
```

If the locked scoring specification requires `Win Prob %` to equal the literal count of binary wins, retain binary outcomes and use the first two techniques. Conditional expectation then becomes an internal calibration oracle.

## 10.3 Expected probability distributions

The ranges below reflect the requested product expectations and proposed calibration targets. They are not independently verified historical league-wide averages for every lineup and exact clock state.

| Starting situation | Proposed central range | Exceptional favorable situations |
|---|---:|---:|
| Down 1 | 40–65% | 65–75% |
| Tied | 55–75% | 75–83% |
| Down 2 | 25–45% | 45–58% |
| Down 3 | 12–30% | 30–42% |

Only the existing down-one situation needs to be playable. The others are useful internal mathematical test fixtures.

Do not directly clamp scores into these ranges.

A genuinely poor lineup against an exceptional defense should occasionally fall below the central band.

A tactically excellent lineup should occasionally exceed it.

### Why 85% is difficult to justify

Suppose a lineup receives the following mutually exclusive outcomes at expiration.

| Outcome | Probability | Conditional victory value |
|---|---:|---:|
| Turnover | 9% | 0 |
| Ordinary two-point attempt | 55% | 55% |
| Three-point attempt | 23% | 39% |
| Two free throws | 13% | 80% |

Expected win probability:

$$
0.55(0.55)+0.23(0.39)+0.13(0.80)
=49.62\%
$$

A simplified second-chance contribution of several additional percentage points might bring this to approximately 53%.

That is a convincing strong basketball possession without requiring an implausible success rate.

---

# 11. Automated diagnostics that explain actual failures

## 11.1 Collect causes during simulation

Each possession should record compact numerical information.

```javascript
{
  handlerId,
  shooterId,
  defenderId,
  helperId,

  helpCommitted,
  switchOccurred,
  passAvailable,
  passAttempted,

  shotZone,
  contestLevel,
  releaseTime,

  turnoverCause,
  missedOpportunity,

  spacingLoss,
  creationLoss,
  pressureLoss,
  clockLoss,
  foulLoss
}
```

A diagnostic should be based on what occurred and why.

### Recommended cause categories

| Cause | Detectable evidence |
|---|---|
| Paint congestion | Additional helpers and reduced rim opportunities |
| Failed creation | No separation, forced bailout attempts |
| Tunnel vision | Available kick-out repeatedly declined |
| Perimeter denial | Flare receiver failed to separate |
| Poor screen | Defender repeatedly navigated the screen |
| Weak short roll | Blitz escaped but advantage wasted |
| No rim pressure | Defense remained attached to shooters |
| Poor free throws | Foul opportunities produced low victory value |
| Clock pressure | Intended action generated insufficient release time |
| Rim protection | Named interior defender disrupted finishing |

## 11.2 Attribute lost win probability

For a bottleneck $k$:

$$
Loss_k=
\frac1{100}\sum_{i=1}^{100}
\left(
V_{i,\text{reference for }k}
-
V_{i,\text{actual}}
\right)
$$

Estimate this using local counterfactual calculations at the relevant decision node.

For example:

- Actual contested rim chance: 43%.
- Estimated chance without the extra helper: 57%.
- Difference: 14 percentage points.
- Frequency of this specific situation: 30%.

Approximate contribution:

$$
0.30(0.57-0.43)=4.2\text{ pp}
$$

This is substantially more informative than simply counting missed layups.

For computational efficiency, store the alternative branch value while resolving the original possession. Reserve complete counterfactual re-simulation for offline verification.

## 11.3 Example diagnostic output

| Observed bottleneck | Player-facing diagnostic |
|---|---|
| Help from two weak shooters | “Two non-shooters let Ben Wallace camp at the rim.” |
| Blitzed tunnel-vision handler | “The trap forced your handler into contested shots despite an open outlet.” |
| Poor flare screening | “The defender beat the screen before your shooter could separate.” |
| Weak primary creation | “Nobody consistently beat the first defender.” |
| Five outside shooters without penetration | “The defense stayed home because nobody threatened the rim.” |
| Good tactical execution, unfavorable misses | “You created clean looks. The defense had to concede the perimeter.” |
| Missed free throws | “You drew contact, but weak free-throw shooting cost you.” |

Only name Ben Wallace if his simulated involvement supports that explanation.

### Proposed diagnostic acceptance rules

- Require a minimum of 10 relevant occurrences in 100 trials for frequency-based explanations.
- Prefer a causal effect exceeding 2 percentage points of estimated win probability.
- Avoid attributing losses to a player based on one isolated miss.
- Do not sum overlapping counterfactual losses as though they were independent.
- If no mechanism clearly dominates, report the strongest observed tactical advantage or limitation.

This will also improve Dynasty's existing Post-Game 2 diagnostics.

---

# 12. Minimal historical player data pipeline

## 12.1 Recommended public sources

| Source | Purpose | Priority |
|---|---|---|
| Basketball-Reference season and career tables | Historical box scores and league baselines | Essential |
| Sumitro Datta's historical NBA dataset | Bulk historical ingestion | Essential |
| NBA Stats through `nba_api` | Modern shooting zones and play-by-play | Essential for modern calibration |
| NBA shot-chart data | Shot locations and zone conversion | High |
| `pbpstats` methodology | Possession reconstruction and event ordering | High |
| Published impact research | Validation and statistical methodology | Supplementary |
| Publicly available tracking summaries | Modern role estimation | Supplementary |

The public historical dataset is a useful bulk source, while NBA Stats endpoints expose shot-chart and play-by-play structures suitable for additional detail. `pbpstats` documentation also highlights differences between data providers that affect possession reconstruction. [Historical NBA statistics](https://www.kaggle.com/datasets/sumitrodatta/nba-aba-baa-stats) [PlayByPlayV3](https://github.com/swar/nba_api/blob/master/docs/nba_api/stats/endpoints/playbyplayv3.md) [ShotChartDetail](https://github.com/swar/nba_api/blob/master/docs/nba_api/stats/endpoints/shotchartdetail.md) [pbpstats](https://pbpstats.readthedocs.io/_/downloads/en/stable/pdf/#page=9)

Public accessibility and redistribution rights are different questions. Before distributing a compiled commercial game dataset, verify the source terms and provenance, particularly for any raw data bundled in the browser.

## 12.2 Recommended offline schema

The primary entity should be a **player-season**, supported by a stable person identity.

### A. Identity and provenance

| Field | Type |
|---|---|
| `personId` | string |
| `seasonId` | string |
| `nbaId` | integer or null |
| `brefId` | string or null |
| `seasonEndYear` | integer |
| `teamId` | string |
| `leagueId` | enum |
| `name` | string |
| `primaryPos` | enum |
| `eligiblePosMask` | integer |
| `heightCm` | integer or null |
| `age` | integer or null |
| `sourceVersion` | string |
| `missingMask` | integer |
| `confidence` | number |

### B. Raw statistical totals

Store totals rather than rounded per-game statistics.

| Fields | Meaning |
|---|---|
| `gp`, `mp` | Games and minutes |
| `fgm`, `fga` | Field goals |
| `fg3m`, `fg3a` | Three-pointers |
| `ftm`, `fta` | Free throws |
| `oreb`, `dreb`, `reb` | Rebounds |
| `ast`, `tov` | Passing and turnovers |
| `stl`, `blk`, `pf` | Defensive events |
| `pts` | Total scoring |

### C. Team and league context

Store these once per team-season or league-season.

```javascript
{
  teamMinutes,
  teamPossessions,
  teamPace,

  teamFga,
  teamFta,
  teamTov,
  teamFgm,

  teamOreb,
  teamDreb,
  opponentOreb,
  opponentDreb,

  leagueTS,
  leagueEFG,
  leagueThreeRate,
  leagueThreePct,
  leagueFTr,
  leaguePace,

  offensiveRating,
  defensiveRating
}
```

### D. Optional shot-level enrichment

```javascript
{
  rimAttempts,
  rimMakes,

  shortMidAttempts,
  shortMidMakes,

  longMidAttempts,
  longMidMakes,

  assistedTwoMakes,
  assistedThreeMakes,

  pullupAttempts,
  catchShootAttempts,

  drawnShootingFouls,
  badPassTurnovers,
  lostBallTurnovers
}
```

The shot-zone data is especially valuable from 1996–97 onward, when historical distance-based shooting tables become available through Basketball-Reference. [1996–97 shooting](https://www.basketball-reference.com/leagues/NBA_1997_shooting.html)

## 12.3 Minimal compiled runtime profile

The browser and Node engine do not need the complete source dataset.

Compile the following compact representation offline.

```javascript
{
  id,
  personId,
  seasonYear,
  positionMask,
  heightCm,

  // Opportunity
  usage,
  naturalMinutes,
  initiation,
  creation,
  ballSecurity,
  passing,
  offBall,
  rimPressure,

  // Shooting
  rimShare,
  threeShare,
  rimPct,
  midPct,
  threePct,
  ftPct,
  foulDrawRate,
  turnoverRate,

  // Tactical skills
  gravity,
  pullup,
  catchShoot,
  screenQuality,
  shortRoll,
  cutting,

  // Rebounding
  offensiveRebound,
  defensiveRebound,

  // Defense
  perimeterDefense,
  interiorDefense,
  helpDefense,
  switchDefense,
  screenNavigation,
  stealRate,
  blockRate,
  foulRate,

  // Reliability
  confidence,
  missingMask
}
```

Midrange share is derived:

$$
q_{mid}=1-q_{rim}-q_3
$$

Each runtime variable needs a defined scale, reference population and estimation procedure.

This is approximately 35–40 numerical characteristics per player-season. At 5,200 players and 40 four-byte numerical fields, the raw numerical payload is approximately 832 KB before identity metadata and compression.

That is entirely manageable for a web game.

### Important distinction

The full Shotclock directory should remain a player identity and eligibility resource.

Simulation profiles should be a separate compiled statistical layer linked to those identities.

A player's existence in Shotclock does not establish that a sufficiently complete basketball profile already exists.

## 12.4 Missing historical statistics

There is a small correction to the historical timeline in the request.

Official NBA steals, blocks and offensive/defensive rebound splits begin in 1973–74. Individual turnovers become official in 1977–78. Team turnovers begin earlier, in 1973–74. [Sports Reference historical records](https://www.sports-reference.com/blog/2026/03/several-dozen-newly-discovered-unofficial-totals-added-to-basketball-reference/)

| Missing field | Fallback |
|---|---|
| Pre-1979–80 3PA and 3P% | Era-role shooting prior with FT evidence |
| Pre-1977–78 individual TOV | Role, assists, usage, position and team-turnover allocation |
| Pre-1973–74 STL | Position-role prior with adjacent observed seasons |
| Pre-1973–74 BLK | Height, role, defensive context and historical evidence |
| Pre-1973–74 OREB/DREB | Allocate total rebounds through position and era-specific prior |
| Missing shooting zones | Estimate from role, height, FTr, 2P% and scoring composition |
| Missing assisted-shot information | Use role, usage, assist rate and position |
| Missing tracking data | Modern role-conditioned statistical proxy |
| Partial 2026–27 season | Current observations shrunk toward prior seasons |
| Low-minute historical players | Stronger shrinkage toward comparable players |

Preserve `null` for genuinely missing raw statistics.

Never silently convert missing steals, blocks or three-point attempts into recorded zeroes.

## 12.5 Reconstructing missing shot zones correctly

For players without direct shot charts:

$$
FG_{2}=
\frac{FGM-3PM}{FGA-3PA}
$$

Estimate an initial rim frequency $q_r$ using role and historical evidence.

Then solve for rim and midrange efficiency subject to:

$$
FG_2=q_rp_r+(1-q_r)p_m
$$

Choose the solution closest to role-based priors:

$$
\min_{p_r,p_m}
\left[
\frac{(p_r-\mu_r)^2}{\sigma_r^2}
+
\frac{(p_m-\mu_m)^2}{\sigma_m^2}
\right]
$$

This is a small constrained numerical problem that can be solved offline.

It ensures the inferred shot profile reproduces the player's observed two-point shooting percentage.

## 12.6 Historical data pipeline

```mermaid
flowchart TD
    A[Historical season totals] --> D[Identity reconciliation]
    B[League and team statistics] --> D
    C[Modern shots and play-by-play] --> D

    D --> E[Validate statistical totals]
    E --> F[Derive rates and opportunities]
    F --> G[Shrink uncertain estimates]
    G --> H[Normalize eras]
    H --> I[Estimate missing skills]
    I --> J[Player profile validation]
    J --> K[Versioned runtime data]
    K --> L[Node and browser engine]
    K --> M[Historical calibration tests]
```

### Data validation requirements

- No duplicate person-season entries.
- Traded players must not be counted twice through both aggregate and individual team rows.
- NBA, ABA and BAA records must retain league identity.
- No percentages above 100%.
- `FGM ≤ FGA`.
- `3PM ≤ FGM`.
- `3PA ≤ FGA`.
- `FTM ≤ FTA`.
- `OREB + DREB = REB` where recorded.
- Every inferred statistic retains provenance.
- Future seasons and incomplete seasons remain distinguishable.
- No accidental use of later-career outcomes when evaluating an earlier season using an as-of methodology.

---

# 13. Determinism and performance engineering

## 13.1 Preserve existing deterministic infrastructure

The existing Dynasty implementation already uses a seeded `sfc32` generator and SHA-derived seeds.

I would retain this infrastructure and standardize its use.

Every reproducible result should be identifiable by:

```javascript
{
  engineVersion,
  dataVersion,
  rulesVersion,
  seed,
  rosterIds,
  configuration,
  opponentId,
  gameIndex
}
```

Keep the existing server-authoritative ranked attempt model and secret seed generation.

The browser can receive the authorized seed or replay information necessary for its permitted simulation context.

## 13.2 Node and browser parity

Seeded randomness alone cannot guarantee identical results across every JavaScript environment.

ECMAScript allows some mathematical functions, including logarithmic and exponential calculations, to be implementation-approximated. [ECMAScript specification](https://tc39.es/ecma262/2026/multipage/numbers-and-dates.html)

Recommended approach:

- Use unsigned 32-bit RNG outputs.
- Use canonical player ordering.
- Avoid locale-dependent sorting.
- Define deterministic tie-breaking.
- Precompute logistic lookup tables offline.
- Quantize runtime probability thresholds.
- Use integer event times.
- Avoid cumulative floating-point comparisons near decision boundaries.
- Run identical golden fixtures across Node, Chromium, Firefox and WebKit.

For example, precompute logistic values from −10 to +10 at increments of $1/1024$, stored as integer probability thresholds.

That requires roughly 80 KB using four-byte values.

## 13.3 Performance architecture

The main advantage of HoopDuel's requirements is that physical 3D animation is unnecessary.

A meaningful simulation can operate using:

- Player feature vectors.
- Discrete tactical states.
- Logical court locations.
- Contest categories.
- Time consumption.
- Conditional probability tables.

Avoid in the hot possession loop:

- Repeated sorting.
- Player profile reconstruction.
- Allocating intermediate arrays.
- Creating strings.
- SHA operations.
- Recalculating lineup-wide attributes on every action.
- Repeated object spreading.
- Generating narrative text.

### Proposed performance budget

A seven-game series at approximately 100 possessions per team contains roughly 1,400 initial offensive possessions.

$$
\frac{20ms}{1400}\approx14.3\mu s
$$

This must also cover second chances and ancillary calculations.

| Operation | Proposed P95 budget |
|---|---:|
| Player and lineup compilation | 0.50ms |
| Seven games of possession resolution | 11.00ms |
| Rotations, series state and overtime | 2.00ms |
| Box-score/event aggregation | 2.00ms |
| Remaining overhead | 4.50ms |
| **Total** | **20.00ms** |

For Final 24:

| Operation | Proposed P95 budget |
|---|---:|
| Assignment across 120 permutations | 0.25ms |
| Tactical and defensive compilation | 0.30ms |
| 100 possession evaluations | 3.20ms |
| Diagnostics | 0.75ms |
| Remaining overhead | 0.50ms |
| **Total** | **5.00ms** |

The existing controlled seven-game benchmark suggests these objectives are plausible on this machine.

Browser performance, lower-end mobile devices and the redesigned engine remain unverified.

---

# 14. Automated calibration and soak-test benchmarks

This is the most important long-term protection against realism regressions.

A simulator can produce convincing individual games while being systematically wrong over thousands of games.

## 14.1 Use four separate calibration populations

| Population | Purpose |
|---|---|
| Historical NBA teams | Verify authentic basketball |
| Historical player-seasons | Verify individual statistics |
| Artificial controlled lineups | Isolate tactical mechanisms |
| Actual HoopDuel boards and drafts | Verify existing game balance |

Do not force all-time superstar lineups to reproduce ordinary NBA league averages.

Calibrate the ordinary NBA environment first, then evaluate the consequences of unusual roster construction.

## 14.2 League-level reference benchmarks

The 2023–24 NBA averaged approximately 114.2 points, 43.5 rebounds, 26.7 assists, 36.6% three-point shooting and 78.4% free-throw shooting.

Basketball-Reference reports a 98.5 pace and 12.1% turnover rate using its definitions. NBA.com's corresponding possession and turnover measures differ slightly because their denominators differ. [Basketball-Reference league averages](https://www.basketball-reference.com/leagues/NBA_stats_per_game.html) [NBA Stats Survey](https://www.nba.com/news/2023-24-nba-stats-survey-league-scoring-averages?lid=b4y04ltsz9bh)

Define one consistent convention in CI.

### Proposed league acceptance gates

Run at least 20,000 full games using 2023–24 representative rosters, rotations and schedule-weighted matchups.

| Metric | Reference | Proposed passing range |
|---|---:|---:|
| PPG | 114.2 | 112.0–116.5 |
| FGA/game | 88.9 | 87.0–91.0 |
| FGM/game | 42.2 | 40.5–44.0 |
| 3PA/game | 35.1 | 33.0–37.5 |
| 3PM/game | 12.8 | 12.0–13.8 |
| FTA/game | 21.7 | 20.0–23.5 |
| FT made/game | 17.0 | 15.5–18.5 |
| FG% | 47.4% | 46.4–48.4% |
| 3PT% | 36.6% | 35.6–37.6% |
| FT% | 78.4% | 77.0–79.8% |
| eFG% | 54.7% | 53.5–55.9% |
| TS% | 58.0% | 56.8–59.2% |
| Pace | 98.5 | 97.0–100.5 |
| Offensive rating | 115.3 | 113.0–117.5 |
| TOV% using BRef convention | 12.1% | 11.3–13.0% |
| ORB% | 24.2% | 22.5–26.0% |
| FTA/FGA | 24.4% | 22.5–26.5% |
| RPG | 43.5 | 42.0–45.0 |
| APG | 26.7 | 25.0–28.5 |
| SPG | 7.5 | 6.8–8.3 |
| BPG | 5.1 | 4.4–5.8 |
| TOV/game | 13.6 | 12.5–14.8 |
| Fouls/game | 18.7 | 17.0–20.5 |

These are proposed CI tolerances around published historical references.

## 14.3 Shot-zone calibration

Use a consistent definition.

- Rim: under four feet.
- Short midrange: four to fourteen feet.
- Long midrange: remaining two-point attempts.
- Three-point: beyond the relevant three-point line.

The distinction matters because grouping floaters and long jumpers together changes the expected midrange percentage.

Public shot-location research places the 2023–24 distribution around 27.4% at the rim, 24.2% short midrange, 9.0% long twos and 39.5% threes, subject to source rounding. [DunkAPI shot zones](https://dunkapi.com/research/nba-shot-selection-by-zone)

| Zone | Frequency acceptance | FG% acceptance |
|---|---:|---:|
| Rim | 25–30% | 65–70% |
| Short midrange | 21–27% | 42–47% |
| Long midrange | 7–11% | 39–45% |
| Three | 37–42% | 35.6–37.6% |

If retaining three runtime channels:

| Zone | Target share | Target FG% |
|---|---:|---:|
| Rim | 27% | 67–69% |
| Combined midrange | 33–34% | 42–45% |
| Three | 39–40% | 36–37% |

Cleaning the Glass's shot-location approach is useful here because it separates the quality of opportunities a team generates from its ability to convert them. [Cleaning the Glass stats](https://cleaningtheglass.com/stat-site-update/) [The Midrange Debate](https://cleaningtheglass.com/the-midrange-debate/)

## 14.4 Player-level realism benchmarks

For players with meaningful samples, replay actual historical roster environments and minutes.

Compare simulated averages against their reference-season performances.

| Metric | Proposed acceptance |
|---|---:|
| PPG mean absolute error | ≤1.75 |
| RPG mean absolute error | ≤1.00 |
| APG mean absolute error | ≤0.85 |
| FGA/game mean absolute error | ≤1.50 |
| FTA/game mean absolute error | ≤0.90 |
| Usage mean absolute error | ≤2.5 pp |
| TS% mean absolute error | ≤2.5 pp |
| 3PA/game mean absolute error | ≤0.85 |
| TOV/game mean absolute error | ≤0.45 |
| Minutes-weighted PPG correlation | ≥0.94 |
| Usage rank correlation | ≥0.90 |

These are proposed release targets for a sufficiently developed engine with adequate player data.

Evaluate high-minute, low-minute and historical-imputation groups separately.

### Superstar and role-player regression tests

Use matched rosters and comparable minutes.

| Test | Proposed acceptance |
|---|---|
| Role player's usage increases by 10 pp | Efficiency generally declines |
| Elite creator's usage increases by 10 pp | Smaller efficiency decline than weak creator |
| High-volume shooter placed beside elite passer | Assisted opportunity frequency improves |
| Weak creator forced to initiate | Turnovers or bailout shots increase |
| High-usage player surrounded by other creators | Scoring opportunity redistributes |
| Replacement bench | Positive scoring with finite, plausible conversion |
| Derrick White in reference historical environment | Mean scoring within player-specific tolerance |
| LeBron in reference historical environment | Mean scoring within player-specific tolerance |

Avoid artificial player scoring caps.

A 48-point individual game is plausible. A persistent 48 PPG expectation needs strong evidence from possessions, minutes, attempts and efficiency.

## 14.5 Distribution and variance testing

The engine should reproduce more than league averages.

| Metric | Initial proposed diagnostic range |
|---|---:|
| Single-team game scoring SD | 10–15 points |
| Game margin SD | 12–17 points |
| Overtime frequency | 3.5–8.0% |
| Games decided by ≤5 | 20–35% |
| Games decided by ≥20 | 8–25% |
| Games decided by ≥40 | <3% |

These are preliminary guardrails. Replace them with exact empirical tolerances derived from the selected historical holdout seasons.

A simulator that produces exactly 114 points every game would satisfy the mean but fail basketball realism.

---

# 15. Strategy separation and exploit testing

The following tests should use matched overall player quality, consistent availability and equal opportunity wherever possible.

When testing extreme constructions such as five centers, use internal engine fixtures. Do not change roster legality in the playable product.

## 15.1 Controlled roster matchup tests

Run at least 10,000 paired games per matchup, swapping venue and preserving matched random scenarios.

| Matchup | Proposed expected result |
|---|---:|
| Identical lineup vs identical lineup | 49–51% |
| Balanced lineup vs five conventional non-shooting centers | Balanced wins 70–90% |
| Balanced lineup vs five isolation-dependent scorers | Balanced wins 58–75% |
| Balanced lineup vs five weak-defending shooters | Balanced wins 55–75% |
| Elite spacing vs otherwise identical poor spacing | Elite spacing wins 58–72% |
| Strong rim protection vs otherwise identical weak rim protection | Strong protection wins 54–65% |
| Strong playmaker vs weak playmaker with comparable scoring | Strong playmaker wins 54–65% |

These are design-validation hypotheses, conditional on the fixture definitions. A five-center group with Jokić and several elite stretch bigs would require different expectations.

## 15.2 Tactical sensitivity tests

| Change | Proposed expected impact |
|---|---|
| Replace second non-shooter with competent spacer | +2 to +6 offensive rating |
| Improve fourth shooter to elite shooter | +0.5 to +3 offensive rating |
| Add elite rim protector to vulnerable defense | −2 to −6 opponent offensive rating |
| Blitz poor passer | +2 to +6 pp forced TOV on targeted actions |
| Blitz elite passer and short-roll creator | More efficient escape opportunities |
| Drop against elite pull-up shooter | Higher pull-up opportunity and efficiency |
| Switch small guard onto dominant interior player | Increase interior attacking opportunity |
| Remove primary creator | Reduced successful creation and increased bailout frequency |
| Increase player FT% by 15 pp | Positive, mathematically proportional FT contribution |

Tactical effects should be evaluated through their targeted mechanisms first. Win-rate changes should follow.

## 15.3 Explicit anti-exploit gates

| Exploit | Proposed failure condition |
|---|---|
| Five-shooter dominance | >75% win rate against a diverse, equal-quality tactical field |
| Five-star automatic victory | Fit-independent dominance after controlling for talent and cost |
| Defense irrelevant | Elite-to-poor defensive substitution changes opponent efficiency by <1 point per 100 |
| Unlimited rebounding | Non-terminating possession or impossible rebound accounting |
| Broken shot selection | Ordinary lineups repeatedly exceed 60% three-point attempt share |
| Guaranteed coverage | One coverage proves optimal against >80% of diverse test opponents |
| Unusable coverage | One coverage is optimal against <5% of diverse test opponents |
| Superstar starvation | Primary creator repeatedly receives implausibly low opportunities |
| Cost exploitation | A particular price-tier construction dominates after accounting for player quality |
| Seed manipulation | Reordering identical player IDs changes basketball probability |
| Diagnostic fabrication | Reported cause has no supporting events |

These should be investigation gates. Do not force a desired distribution by directly adjusting the final winner.

## 15.4 Preserve existing Dynasty balance gates

The existing project already differentiates naive, smart and elite decision-making bots.

Continue using that established framework alongside basketball realism tests.

| Existing bot category | Current v3 soak-script acceptance |
|---|---:|
| Naive | Ring #1 ≤12% |
| Smart | Ring #1 22–40% |
| Elite | Ring #1 50–72% |

The older documented preferred targets are narrower.

Keep the active version's locked requirements authoritative. Do not automatically apply older progression expectations to a different four-round specification.

The crucial sequencing is:

1. Establish physically coherent basketball.
2. Establish plausible player distributions.
3. Establish tactical sensitivity.
4. Recalibrate existing Dynasty difficulty and boss parameters.
5. Verify existing progression targets.

Changing the basketball coefficients merely to reach a desired Dynasty completion rate would damage all three modes.

---

# 16. Final 24 calibration tests

## 16.1 Probability accuracy

Generate a reference set containing at least:

- 1,000 legal five-player lineups.
- All three locked-pair categories.
- All three existing play calls.
- Multiple historical defensive profiles.
- A mixture of strong, weak and complementary builds.

For each fixture, compute a high-precision offline reference using at least 20,000 trials or exact conditional evaluation where practical.

Compare the production 100-simulation output.

| Metric | Proposed acceptance |
|---|---:|
| Mean absolute error vs reference | ≤2.5 pp |
| 95th percentile absolute error | ≤6 pp |
| Mean signed bias | ≤0.5 pp |
| Identical input reproducibility | 100% |
| Player-order invariance | 100% |
| Correctly rank lineups with ≥8 pp true difference | ≥95% |
| Correctly rank lineups with ≥5 pp true difference | ≥88% |
| Illegal automatic role assignment | 0 |
| Unexplained impossible outcomes | 0 |

The accuracy targets are ambitious for 100 binary trials. That is why stratification and conditional evaluation should be investigated early.

## 16.2 Distribution checks

For representative legal down-one challenges:

| Metric | Initial target |
|---|---:|
| Median probability | 44–55% |
| Central 80% of submissions | Approximately 32–65% |
| Strong optimized lineups | Commonly 55–70% |
| Probability above 80% | <1% |
| Probability above 85% | Exceptional and manually reviewed |
| Severe statistical impossibility | 0 |

These are proposed puzzle calibration targets. Historical game-state evidence should be used to revise them if they conflict with actual basketball.

## 16.3 Validate probability against real basketball

Create a historical endgame dataset from public play-by-play.

Select all relevant possessions starting with:

- Fourth quarter or overtime.
- Known possession.
- Appropriate score differential.
- Relevant remaining time.
- Known bonus state where available.

Include turnovers and possessions without shots.

Filtering only shots would overstate success by excluding failed offensive execution.

Use grouped holdouts by game and season.

Evaluate:

$$
Brier=\frac1N\sum_i(p_i-y_i)^2
$$

Also measure:

- Calibration error by probability band.
- Calibration intercept and slope.
- Log loss.
- Reliability by score differential.
- Reliability by remaining clock.
- Performance against an ordinary historical win-probability baseline.

Suggested acceptance:

| Metric | Target |
|---|---:|
| Expected calibration error | ≤0.03 with adequate data |
| Calibration slope | 0.90–1.10 |
| Calibration intercept | Within ±0.05 log odds |
| Brier score | At least competitive with the held-out contextual baseline |

Real historical outcomes validate general game-state probabilities.

They cannot directly prove the exact probability of a hypothetical cross-era lineup against the 2004 Pistons. That remains a model-based estimate.

---

# 17. Engineering invariants

These should be hard failures, with zero tolerance.

```javascript
assert(Number.isFinite(probability))
assert(probability >= 0 && probability <= 1)

assert(player.fgm <= player.fga)
assert(player.tpm <= player.tpa)
assert(player.tpm <= player.fgm)

assert(player.ftm <= player.fta)

assert(
  player.pts ===
  2 * player.fgm + player.tpm + player.ftm
)

assert(
  player.reb === player.oreb + player.dreb
)
```

Additional required invariants:

- Team score equals all credited scoring events.
- Box scores match the event stream.
- Replacement scoring is included in team accounting.
- Only on-court players receive live events.
- No player assists himself.
- No more than one assist per made field goal.
- No rebound follows a made final free throw.
- A missed first FT followed by a made final FT produces no rebound.
- A buzzer-beater must have a legal release.
- Every possession terminates.
- Offensive rebounds retain the possession identifier.
- Every player profile is finite.
- Every regulation team has 240 combined player-minutes before rounding.
- Every overtime adds 25 combined player-minutes.
- Series terminate at the existing required win threshold.
- All ranked public output restrictions remain intact.
- Identical inputs produce identical event sequences in supported environments.

The first test suite should contain explicit regression cases for every problem identified in section 0.

---

# 18. Recommended CI schedule

| Test suite | Frequency | Proposed scale |
|---|---|---:|
| Mathematical unit tests | Every commit | All formulas |
| Player schema validation | Every data change | Every player-season |
| Deterministic replay fixtures | Every commit | 1,000 fixtures |
| Basketball accounting | Every commit | 1,000 games |
| Quick tactical regression | Every commit | 2,000 paired games |
| Browser parity | Every release candidate | Node plus three browser engines |
| League realism | Nightly | 20,000 games |
| Player profile replay | Nightly | Historical player fixtures |
| Strategy separation | Nightly or scheduled | 10,000 games per matchup |
| Dynasty bot balance | Scheduled | Existing 10,000-seed framework |
| Final 24 precision | Scheduled | High-sample reference comparisons |
| Exploit search | Scheduled | At least 100,000 candidate roster evaluations |
| Long-running stability | Release candidate | 1 million possessions |

Performance tests should measure both warm and cold execution, with dedicated reference hardware for reliable release gates.

For the production performance requirements, use:

- P95 <5ms for 100 Final 24 trials.
- P95 <20ms for seven complete engine games, including statistics.
- P95 <20ms for 100 ordinary possessions.
- No deterministic parity failures.

Measure full play-by-play serialization separately, alongside an end-to-end benchmark that includes it.

---

# 19. Recommended implementation roadmap

## Phase 0 — Establish the current baseline

**Priority: Immediate**

Before developing the redesigned mathematics:

- Preserve a versioned collection of existing simulation inputs and expected outputs.
- Document the exact local v3 implementation that is authoritative.
- Capture current player data completeness.
- Capture current scoring, shooting, turnover and rebounding distributions.
- Capture existing gameplay balance.
- Preserve player hierarchy, coverage, coach and system behavior as compatibility requirements.

**Exit condition:** A reproducible baseline exists for evaluating every subsequent change.

---

## Phase 1 — Resolve fundamental mathematical defects

**Priority: P0**

The first engineering implementation should address:

1. Uninitialized replacement attributes.
2. Invalid probability propagation.
3. Incorrect shot-zone defensive adjustments.
4. Free-throw rebound eligibility.
5. Block double-counting.
6. Offensive rebound continuation.
7. On-court lineup context.
8. Overtime consistency.
9. Box score and event reconciliation.

Do not simultaneously redesign every player profile.

It is important to isolate how much of the current realism problem comes from implementation defects.

**Exit condition:** All accounting invariants pass, and replacement players score plausibly.

---

## Phase 2 — Build the statistical profile compiler

**Priority: P0**

Start with the 362 curated base players and existing Dynasty season variants.

Collect:

- Actual minutes.
- Actual FGA and FTA.
- Actual usage.
- Turnovers.
- Shooting efficiency.
- Three-point volume.
- Rebound rates.
- Era-specific league baselines.

Generate a complete data-quality report.

Only after this smaller curated population is reliable should the pipeline expand toward 1,000–5,200 historical identities.

**Exit condition:** At least 95% of modern curated player-seasons have verified core statistics where those statistics are publicly recorded. Every remaining missing value has a documented fallback.

---

## Phase 3 — Develop the unified possession kernel independently

**Priority: P0**

Implement the shared basketball mechanics in isolation.

Initially include:

- Handler selection.
- Offensive action.
- Defensive response.
- Passing.
- Shot selection.
- Fouls and free throws.
- Turnovers.
- Rebounding.
- Event reduction.
- Clock management.

Keep existing mode controllers operational during development.

**Exit condition:** The standalone kernel reproduces representative historical NBA basketball and passes performance and accounting tests.

---

## Phase 4 — Add role-based tactical interactions

**Priority: P1**

Add the five offensive flaw mechanisms, usage curves, spacing, gravity and defensive coverage interactions.

Test them in small controlled scenarios before mixing every strategy together.

The most important experiments are:

1. One non-shooter versus two.
2. Elite creator versus replacement creator.
3. Elite passer versus tunnel vision under Blitz.
4. Pull-up shooter versus Drop.
5. Interior scorer versus switching mismatch.
6. Five shooters without rim pressure.
7. Three complementary stars versus three ball-dependent stars.

**Exit condition:** Strategic differences occur through identifiable basketball mechanisms.

---

## Phase 5 — Prototype Final 24 using the shared kernel

**Priority: P1, with early technical validation**

Final 24 deserves an early isolated prototype because it exposes problems in shot creation, clock management and diagnostic causality more clearly than a full-game average.

Implement internally:

- Automatic role assignment.
- Three existing play calls.
- Historical defensive profiles.
- Clock-aware tactical transitions.
- 100 deterministic scenarios.
- Conditional outcomes.
- Continuation probabilities.
- One-line diagnostic selection.

No additional game modes or selectable rules are needed.

**Exit condition:** Probability accuracy, deterministic parity, diagnostics and <5ms performance targets are demonstrated.

---

## Phase 6 — Integrate with Dynasty

**Priority: P1**

Have the existing Dynasty controller provide:

- Starting five.
- Optional sixth man.
- Hierarchy.
- Closing configuration.
- Coaches.
- Systems.
- Coverage.
- Existing modifiers.
- Existing wear and series state.
- Post-Game 2 adjustments.

Each input should influence relevant basketball events through the shared kernel.

During validation, run the existing and redesigned simulation independently against the same scenario inputs.

The comparison should identify changes in:

- Player scoring.
- Team efficiency.
- Strategy effectiveness.
- Boss difficulty.
- Existing bot success rates.
- Post-Game 2 usefulness.

**Exit condition:** The redesigned model satisfies the established Dynasty product balance requirements while maintaining basketball realism.

---

## Phase 7 — Integrate with Live Drafts

**Priority: P1**

Replace the legacy aggregate score-generation path after the kernel has been validated.

Preserve:

- Existing auction and snake formats.
- Existing roster constraints.
- Existing rotations.
- Existing Closing 5 decisions.
- Existing gameplans.
- Existing one-game and series structures.
- Existing multiplayer authority.
- Existing results and recap contracts.

The most significant improvement will be deriving the final score, player statistics and play-by-play from one event stream.

**Exit condition:** Every displayed basketball result reconciles with the underlying events across all supported roster sizes and series lengths.

---

## Phase 8 — Expand historical coverage and optimize

**Priority: P2**

Only after the core engine performs reliably:

- Expand the complete historical player population.
- Improve pre-1979 shooting estimation.
- Improve historical defensive inference.
- Develop richer play-type tendencies.
- Improve fatigue and rotation calibration.
- Optimize typed-array storage.
- Expand adversarial lineup searches.
- Improve mobile-browser performance.

### What I would defer

| Feature | Reason to defer |
|---|---|
| Continuous 2D player-coordinate simulation | Significant complexity with limited reliable historical tracking data |
| Full physical ball trajectories | Unnecessary for the requested statistical outcomes |
| Runtime neural networks | Additional complexity and parity risk |
| Thousands of manually authored player tendencies | Difficult to maintain and validate |
| Complex momentum systems | Can obscure poor underlying calibration |
| Advanced defender-specific tracking reconstruction | Historical coverage is incomplete |
| Highly detailed injury modeling | Outside the central simulation objective |

---

# 20. Open technical decisions before implementation

These decisions affect mathematical interpretation. Existing locked product decisions should take precedence wherever they already answer them.

| Decision | My recommendation |
|---|---|
| Which historical representation powers a base legend? | Preserve the existing intended card identity and associate it with a documented statistical reference |
| What defines the common cross-era environment? | Multi-season modern reference with versioned era adjustments |
| Does Final 24 mean literal game victory? | Use continuation value for any remaining time |
| Must 100 sims mean exactly 100 binary outcomes? | Prefer 100 conditional-value simulations if consistent with the locked scoring contract |
| What is the assumed inbound and bonus state? | Explicit fixed initial conditions in the challenge configuration |
| How should historical non-shooters translate? | Evidence-based shooting inference with conservative uncertainty |
| How are historical defense tendencies established? | Actual personnel and era-relative team statistics, supplemented by justified historical evidence |
| How should existing Dynasty modifiers translate? | Preserve their specified tactical benefits through relevant event probabilities |
| Where should hidden difficulty adjustment live? | Dynasty-specific calibration layer with bounded, measurable effects |
| What must remain identical across platforms? | Probability thresholds, event sequence, final score, player statistics and diagnostic selection |

---

# Final recommendation

If I were directing HoopDuel's engineering effort, I would allocate development attention approximately as follows.

| Area | Development emphasis |
|---|---:|
| Player data quality and historical normalization | 30% |
| Possession mechanics and statistical accounting | 25% |
| Offensive and defensive tactical interactions | 20% |
| Calibration, testing and exploit resistance | 15% |
| Performance and platform parity | 10% |

The existing engine already demonstrates that the required performance is plausible.

**The largest obstacle is basketball validity.** A faster engine using incomplete player profiles and overlapping modifiers will still produce unrealistic results.

My recommended order of work is therefore:

1. **Repair the confirmed mathematical defects.**
2. **Acquire accurate player-season opportunities and efficiency statistics.**
3. **Develop the shared possession kernel.**
4. **Prove it reproduces real NBA basketball.**
5. **Validate Final 24's tactical probability model.**
6. **Integrate Dynasty and Live Drafts while preserving their existing rules.**
7. **Expand historical coverage and run adversarial balance testing.**

The strongest possible version of HoopDuel would allow a player to understand exactly why a lineup succeeded, identify which basketball decision failed, and improve their next attempt through genuine basketball knowledge.

That is the standard the simulation architecture should be built around.
