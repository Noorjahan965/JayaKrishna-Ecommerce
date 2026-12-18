import { useState } from "react";
import { useAsync, useDocumentTitle } from "../hooks";
import { adminApi } from "../services/api";
import { EmptyState, Loading, Notice } from "../components/ui";

function PincodeForm({ row, states, onSaved, onCancel }) {
  const [f, setF] = useState({
    prefix: row?.prefix || "",
    state_id: row?.state_id ?? "",
    area: row?.area || "",
  });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!/^[0-9]{3}$/.test(f.prefix))
      return setErr("Enter exactly 3 digits, for example 625");
    if (!f.state_id) return setErr("Choose a state");
    setBusy(true);
    setErr(null);
    try {
      await adminApi.savePincode(row?.id, {
        prefix: f.prefix,
        state_id: Number(f.state_id),
        area: f.area,
      });
      onSaved();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} style={{ marginBottom: 24 }}>
      <h3>{row ? "Edit PIN code prefix" : "Add new PIN code prefix"}</h3>
      <div className="grid-2">
        <div className="admin-field">
          <label>
            First 3 digits of the PIN code * (e.g. 625)
            <input
              className="admin-input wide"
              required
              inputMode="numeric"
              maxLength={3}
              value={f.prefix}
              onChange={(e) =>
                setF({ ...f, prefix: e.target.value.replace(/\D/g, "") })
              }
            />
          </label>
        </div>
        <div className="admin-field">
          <label>
            State *
            <select
              className="admin-input wide"
              required
              value={f.state_id}
              onChange={set("state_id")}
            >
              <option value="">Choose a state</option>
              {states.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="admin-field">
        <label>
          Area name (optional, e.g. Madurai)
          <input
            className="admin-input wide"
            maxLength={100}
            value={f.area}
            onChange={set("area")}
          />
        </label>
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

export function AdminPincodes() {
  useDocumentTitle("PIN Codes");
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(null); // null | 'new' | a row
  const [msg, setMsg] = useState(null);
  const { data: states } = useAsync(adminApi.states);
  const { data, error } = useAsync(adminApi.pincodes, [tick]);

  const saved = () => {
    setEditing(null);
    setTick((t) => t + 1);
  };
  const del = async (row) => {
    if (!window.confirm(`Delete PIN code prefix "${row.prefix}"?`)) return;
    setMsg(null);
    try {
      await adminApi.deletePincode(row.id);
      setTick((t) => t + 1);
    } catch (e) {
      setMsg(e.message);
    }
  };

  return (
    <>
      <h2>PIN Codes</h2>
      <p className="small muted">
        Add the first 3 digits of every PIN code area we deliver to. Customers
        with any other PIN code cannot place an order.
      </p>
      <p>
        <button
          className="btn btn-accent btn-sm"
          disabled={!states}
          onClick={() => setEditing("new")}
        >
          + Add PIN code prefix
        </button>
      </p>
      {states && states.length === 0 && (
        <Notice kind="error">Add at least one state first.</Notice>
      )}

      {editing && states && (
        <PincodeForm
          key={editing === "new" ? "new" : editing.id}
          row={editing === "new" ? null : editing}
          states={states}
          onSaved={saved}
          onCancel={() => setEditing(null)}
        />
      )}
      {msg && <Notice kind="error">{msg}</Notice>}
      {error && <Notice kind="error">{error.message}</Notice>}

      {!data ? (
        <Loading />
      ) : data.length === 0 ? (
        <EmptyState title="No PIN code prefixes yet">
          Use the button above to add one.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>First 3 digits</th>
                <th>State</th>
                <th>Area</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.prefix}</strong>
                  </td>
                  <td>{r.state_name}</td>
                  <td>{r.area}</td>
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