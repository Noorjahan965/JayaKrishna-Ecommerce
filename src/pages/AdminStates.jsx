import { useState } from "react";
import { useAsync, useDocumentTitle } from "../hooks";
import { adminApi } from "../services/api";
import { EmptyState, Loading, Notice } from "../components/ui";

function StateForm({ row, onSaved, onCancel }) {
  const [f, setF] = useState({
    code: row?.code || "",
    name: row?.name || "",
  });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await adminApi.saveState(row?.id, f);
      onSaved();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} style={{ marginBottom: 24 }}>
      <h3>{row ? "Edit state" : "Add new state"}</h3>
      <div className="grid-2">
        <div className="admin-field">
          <label>
            State code * (e.g. TN)
            <input
              className="admin-input wide"
              required
              minLength={2}
              maxLength={10}
              value={f.code}
              onChange={set("code")}
            />
          </label>
        </div>
        <div className="admin-field">
          <label>
            State name *
            <input
              className="admin-input wide"
              required
              minLength={2}
              value={f.name}
              onChange={set("name")}
            />
          </label>
        </div>
      </div>
      {err && <Notice kind="error">{err}</Notice>}
      <p>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>{" "}
        <button type="button" className="btn btn-outline" onClick={onCancel}>
          Cancel
        </button>
      </p>
    </form>
  );
}

export function AdminStates() {
  useDocumentTitle("States");
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(null); // null | 'new' | a row
  const [msg, setMsg] = useState(null);
  const { data, error } = useAsync(adminApi.states, [tick]);

  const saved = () => {
    setEditing(null);
    setTick((t) => t + 1);
  };
  const del = async (row) => {
    if (!window.confirm(`Delete state "${row.name}"?`)) return;
    setMsg(null);
    try {
      await adminApi.deleteState(row.id);
      setTick((t) => t + 1);
    } catch (e) {
      setMsg(e.message);
    }
  };

  return (
    <>
      <h2>States</h2>
      <p>
        <button className="btn btn-accent btn-sm" onClick={() => setEditing("new")}>
          + Add state
        </button>
      </p>

      {editing && (
        <StateForm
          key={editing === "new" ? "new" : editing.id}
          row={editing === "new" ? null : editing}
          onSaved={saved}
          onCancel={() => setEditing(null)}
        />
      )}
      {msg && <Notice kind="error">{msg}</Notice>}
      {error && <Notice kind="error">{error.message}</Notice>}

      {!data ? (
        <Loading />
      ) : data.length === 0 ? (
        <EmptyState title="No states yet">
          Use the button above to add one.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.code}</strong>
                  </td>
                  <td>{r.name}</td>
                  <td className="actions-cell">
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setMsg(null);
                        setEditing(r);
                      }}
                    >
                      Edit
                    </button>
                    <button className="btn btn-outline btn-sm" onClick={() => del(r)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}