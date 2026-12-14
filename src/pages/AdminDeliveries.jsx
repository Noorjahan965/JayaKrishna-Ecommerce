import { useState } from "react";
import { useAsync, useDocumentTitle } from "../hooks";
import { adminApi } from "../services/api";
import { EmptyState, Loading, Notice } from "../components/ui";

function DeliveryForm({ row, states, onSaved, onCancel }) {
  const [f, setF] = useState({
    code: row?.code || "",
    delivery_type: row?.delivery_type || "Road",
    state_id: row?.state_id ?? "",
    start_date: row?.start_date || "",
    end_date: row?.end_date || "",
  });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!f.state_id) return setErr("Choose a state");
    if (f.end_date < f.start_date)
      return setErr("End date cannot be before the start date");
    setBusy(true);
    setErr(null);
    try {
      await adminApi.saveDelivery(row?.id, {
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
      <h3>{row ? "Edit delivery" : "Add new delivery"}</h3>
      <div className="grid-2">
        <div className="admin-field">
          <label>
            Delivery code * (e.g. ROAD-KL)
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
            Delivery type *
            <select
              className="admin-input wide"
              value={f.delivery_type}
              onChange={set("delivery_type")}
            >
              <option value="Road">Road</option>
              <option value="Air">Air</option>
            </select>
          </label>
        </div>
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
      <div className="grid-2">
        <div className="admin-field">
          <label>
            Start date *
            <input
              className="admin-input wide"
              type="date"
              required
              value={f.start_date}
              onChange={set("start_date")}
            />
          </label>
        </div>
        <div className="admin-field">
          <label>
            End date *
            <input
              className="admin-input wide"
              type="date"
              required
              value={f.end_date}
              onChange={set("end_date")}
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

export function AdminDeliveries() {
  useDocumentTitle("Delivery");
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(null); // null | 'new' | a row
  const [msg, setMsg] = useState(null);
  const { data: states } = useAsync(adminApi.states);
  const { data, error } = useAsync(adminApi.deliveries, [tick]);

  const saved = () => {
    setEditing(null);
    setTick((t) => t + 1);
  };
  const del = async (row) => {
    if (!window.confirm(`Delete delivery "${row.code}"?`)) return;
    setMsg(null);
    try {
      await adminApi.deleteDelivery(row.id);
      setTick((t) => t + 1);
    } catch (e) {
      setMsg(e.message);
    }
  };

  return (
    <>
      <h2>Delivery</h2>
      <p>
        <button
          className="btn btn-accent btn-sm"
          disabled={!states}
          onClick={() => setEditing("new")}
        >
          + Add delivery
        </button>
      </p>
      {states && states.length === 0 && (
        <Notice kind="error">Add at least one state first.</Notice>
      )}

      {editing && states && (
        <DeliveryForm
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
        <EmptyState title="No deliveries yet">
          Use the button above to add one.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Type</th>
                <th>State</th>
                <th>Period</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.code}</strong>
                  </td>
                  <td>{r.delivery_type}</td>
                  <td>{r.state_name}</td>
                  <td>
                    {r.start_date} to {r.end_date}
                  </td>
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