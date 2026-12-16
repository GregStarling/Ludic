# Licensing

Ludic is free to use for private, commercial, and personal game development. It requires no accounts, subscriptions, telemetry, or proprietary backend.

Because Ludic combines software tooling with an educational reference library, it uses two standard open licenses:

| Component / Directory | License | Applies To |
| :--- | :--- | :--- |
| `bin/`, `src/`, `package.json` | [MIT](LICENSE-MIT) | Deterministic CLI, state validator, scorecard engine, audit diffing, installer |
| `skills/` | [MIT](LICENSE-MIT) | Ludic Director skill (`/ludic`) and specialist playbooks |
| `starter/` | [MIT](LICENSE-MIT) | Project initialization files, JSON schemas, and working templates |
| `adapters/` | [MIT](LICENSE-MIT) | IDE and agent environment adapters |
| `tests/` | [MIT](LICENSE-MIT) | Fixtures, behavioral scenarios, and automated test suite |
| `handbook/` | [CC BY 4.0](LICENSE-CC-BY-4.0) | Educational game design handbook, frameworks, principles, lifecycle, and methods |
| `docs/` & `README.md` | [MIT](LICENSE-MIT) / [CC BY 4.0](LICENSE-CC-BY-4.0) | Tooling docs & CLI references are MIT; educational walkthrough prose citing the handbook follows CC BY 4.0 |

## Mixed-Package Distribution Notice

When redistributing Ludic as a complete bundle (or adapting parts of both components), include both [`LICENSE-MIT`](LICENSE-MIT) and [`LICENSE-CC-BY-4.0`](LICENSE-CC-BY-4.0) along with this notice. Games you design or build using Ludic are 100% yours under whatever license or commercial terms you choose—using Ludic imposes no copyleft or attribution requirement on your shipped game.
