import { useState } from "react";
import { useAsync, useDocumentTitle } from "../hooks";
import { adminApi } from "../services/api";
import { EmptyState, Loading, Notice } from "../components/ui";

function CourierForm({ row, states, onSaved, onCancel }) {
  const [f, setF] = useState({
    code: row?.code || "",
    name: row?.name || "",
    address: row?.address || "",
    state_id: row?.state_id ?? "",
  });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!f.state_id) return setErr("Choose a state");
    setBusy(true);
    setErr(null);
    try {
      await adminApi.saveCourier(row?.id, {
        ...f,
        state_id: Number(f.state_id),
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
      <h3>{row ? "Edit courier" : "Add new courier"}</h3>
      <div className="grid-2">
        <div className="admin-field">
          <label>
            Courier code * (e.g. DTDC)
            <input
              className="admin-input wide"
              required
              minLength={2}
              maxLength={20}
              value={f.code}
              onChange={set("code")}
            />
          </label>
        </div>
        <div className="admin-field">
          <label>
            Courier name *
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
      <div className="admin-field">
        <label>
          Address *
          <textarea
            className="admin-input wide"
            rows={2}
            required
            minLength={5}
            value={f.address}
            onChange={set("address")}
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
                {s.name} ({s.code})
              </option>
            ))}
          </select>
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

export function AdminCouriers() {
  useDocumentTitle("Couriers");
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(null); // null | 'new' | a row
  const [msg, setMsg] = useState(null);
  const { data: states } = useAsync(adminApi.states);
  const { data, error } = useAsync(adminApi.couriers, [tick]);

  const saved = () => {
    setEditing(null);
    setTick((t) => t + 1);
  };
  const del = async (row) => {
    if (!window.confirm(`Delete courier "${row.name}"?`)) return;
    setMsg(null);
    try {
      await adminApi.deleteCourier(row.id);
      setTick((t) => t + 1);
    } catch (e) {
      setMsg(e.message);
    }
  };

  return (
    <>
      <h2>Couriers</h2>
      <p>
        <button
          className="btn btn-accent btn-sm"
          disabled={!states}
          onClick={() => setEditing("new")}
        >
          + Add courier
        </button>
      </p>
      {states && states.length === 0 && (
        <Notice kind="error">Add at least one state first.</Notice>
      )}

      {editing && states && (
        <CourierForm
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
        <EmptyState title="No couriers yet">
          Use the button above to add one.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Address</th>
                <th>State</th>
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
                  <td>{r.address}</td>
                  <td>{r.state_name}</td>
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
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => del(r)}
                    >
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