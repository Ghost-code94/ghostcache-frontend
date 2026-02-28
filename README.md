# ghostcache-frontend
ghostcache.app frontend

## Agent V1 Flag

To use the streaming Agent V1 UI path in Ask AI:

- `REACT_APP_AGENT_V1=true`

Example:

```bash
export REACT_APP_AGENT_V1=true
```

When this flag is not set (or set to `false`), the frontend uses the legacy `/api/chat` flow.
