import { useEffect, useRef, useState } from "react";
import {
  getCredentialScope,
  type CredentialScope,
  type Configuration,
  type SessionCredentials,
} from "@unravel/engine";
import ui from "./Configuration.module.css";

export function ApiAccess({
  config,
  credentials,
  rejected,
  onUpdated,
}: {
  config: Configuration;
  rejected: ReadonlySet<string>;
  onUpdated: (api: string) => void;
  credentials: SessionCredentials;
}) {
  const [selected, select] = useState<CredentialScope>();
  const [, refresh] = useState(0);
  useEffect(() => {
    function clear() {
      credentials.clear();
      select(undefined);
      refresh((i) => i + 1);
    }
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, [credentials]);
  const scopes = Object.keys(config.apis).flatMap(
    (api) => getCredentialScope(config.apis, api) ?? [],
  );
  if (!scopes.length) return null;
  return (
    <section className={ui.access} aria-label="API access">
      <h3>API access</h3>
      {scopes.map((scope) => (
        <div key={scope.api} className={ui.entry}>
          <div>
            <strong>{scope.api}</strong>
            <bdi>{scope.origin}</bdi>
          </div>
          {rejected.has(scope.api) ? (
            <button className={ui.open} onClick={() => select(scope)}>
              Sign in again<span className={ui.hidden}> for {scope.api}</span>
            </button>
          ) : !credentials.has(scope) ? (
            <button className={ui.open} onClick={() => select(scope)}>
              Set {scope.type === "bearer" ? "token" : "key"}
              <span className={ui.hidden}> for {scope.api}</span>
            </button>
          ) : null}
          {credentials.has(scope) && (
            <button
              className={ui.open}
              onClick={() => {
                credentials.remove(scope);
                onUpdated(scope.api);
                refresh((i) => i + 1);
              }}
            >
              Forget<span className={ui.hidden}> {scope.api}</span>
            </button>
          )}
        </div>
      ))}
      {selected && (
        <Prompt
          scope={selected}
          credentials={credentials}
          close={(saved) => {
            if (saved) onUpdated(selected.api);
            select(undefined);
          }}
        />
      )}
    </section>
  );
}

function Prompt({
  scope,
  credentials,
  close,
}: {
  scope: CredentialScope;
  credentials: SessionCredentials;
  close: (saved?: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    const node = dialog.current!;
    const field = input.current!;
    node.showModal();
    field.focus();
    return () => {
      field.value = "";
      node.close();
    };
  }, []);
  const label = scope.type === "bearer" ? "Bearer token" : "API key";
  return (
    <dialog
      ref={dialog}
      className={ui.dialog}
      aria-labelledby="access-heading"
      onCancel={() => close()}
    >
      <h2 id="access-heading">Set API access</h2>
      <p>
        Confirm the destination before entering a credential for{" "}
        <strong>
          <bdi>{scope.api}</bdi>
        </strong>
        .
      </p>
      <div className={ui.destination}>
        <bdi dir="ltr">{scope.origin}</bdi>
        <code>{scope.header}</code>
      </div>
      <form
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          try {
            credentials.set(scope, input.current!.value);
          } catch {
            setInvalid(true);
            return;
          }
          close(true);
        }}
      >
        <label>
          {label}
          <input
            ref={input}
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
            aria-invalid={invalid}
            onChange={() => setInvalid(false)}
          />
        </label>
        {invalid && (
          <p role="alert">Use printable ASCII characters without spaces.</p>
        )}
        <p className={ui.note}>
          Kept in memory for this workspace only. Setting it sends no request.
          Reload or choose Forget to clear it.
        </p>
        <div className={ui.actions}>
          <button type="button" onClick={() => close()}>
            Cancel
          </button>
          <button className={ui.primary} type="submit">
            Use for session
          </button>
        </div>
      </form>
    </dialog>
  );
}
