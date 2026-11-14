# Project Config

**Project:** Loyalty System
**Created:** 2026-11-14

## Project Settings

```yaml
project:
  name: loyalty-system
  version: 0.0.0
```

## Integrations

### SonarQube

```yaml
sonarqube:
  enabled: true
  project_key: loyalty-system
```

### Enterprise Plan Audit

```yaml
enterprise_plan_audit:
  enabled: false
```

### Security Audit

```yaml
security_audit:
  enabled: true
  default_profile: standard
```

### Special Flows Presets

```yaml
special_flows:
  pstack: enabled
  uxui: enabled
  design_research: enabled
  row_overrides: {}
  disabled_rows: []
```

Edit with `/paul-config` (configure special flows); it keeps `.paul/SPECIAL-FLOWS.md` in step.
Default: everything SPECIAL-FLOWS.md references is enabled; only `disabled` or a `disabled_rows` entry turns it off.

## Preferences

```yaml
preferences:
  auto_commit: false
  verbose_output: false
```

---
*Config created: 2026-11-14*
