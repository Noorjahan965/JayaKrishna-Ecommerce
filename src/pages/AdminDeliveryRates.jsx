import { useState } from "react";
import { useAsync, useDocumentTitle } from "../hooks";
import { adminApi } from "../services/api";
import { EmptyState, Loading, Notice } from "../components/ui";

function RateForm({ row, deliveries, couriers, onSaved, onCancel }) {
  const [f, setF] = useState({
    delivery_id: row?.delivery_id ?? "",
    courier_id: row?.courier_id ?? "",
    start_date: row?.start_date || "",
    end_date: row?.end_date || "",
    rate_per_kg: row?.rate_per_kg ?? "",
    min_rate: row?.min_rate ?? "",
  });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const chosen = deliveries.find((d) => d.id === Number(f.delivery_id));

  const submit = async (e) => {
    e.preventDefault();
    if (!chosen) return setErr("Choose a delivery");
    if (!f.courier_id) return setErr("Choose a courier");
    if (f.end_date < f.start_date)
      return setErr("End date cannot be before the start date");
    const rate = Number(f.rate_per_kg);
    const min = Number(f.min_rate);
    if (!Number.isFinite(rate) || rate < 0 || !Number.isFinite(min) || min < 0)
      return setErr("Rates must be zero or more");
    setBusy(true);
    setErr(null);
    try {
      await adminApi.saveDeliveryRate(row?.id, {
        delivery_id: chosen.id,
        courier_id: Number(f.courier_id),
        state_id: chosen.state_id,
        start_date: f.start_date,
        end_date: f.end_date,
        rate_per_kg: rate,
        min_rate: min,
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
      <h3>{row ? "Edit mapping" : "Add new mapping"}</h3>
      <div className="grid-2">
        <div className="admin-field">
          <label>
            Delivery *
            <select
              className="admin-input wide"
              required
              value={f.delivery_id}
              onChange={set("delivery_id")}
            >
              <option value="">Choose a delivery</option>
              {deliveries.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} · {d.delivery_type} · {d.state_name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="admin-field">
          <label>
            Courier *
            <select
              className="admin-input wide"
              required
              value={f.courier_id}
              onChange={set("courier_id")}
            >
              <option value="">Choose a courier</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <p className="small muted">
        State: {chosen ? `${chosen.state_name} (${chosen.state_code})` : "follows the delivery you choose"}
      </p>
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
      <div className="grid-2">
        <div className="admin-field">
          <label>
            Rate per kg (₹) *
            <input
              className="admin-input wide"
              type="number"
              min="0"
              step="0.01"
              required
              value={f.rate_per_kg}
              onChange={set("rate_per_kg")}
            />
          </label>
        </div>
        <div className="admin-field">
          <label>
            Minimum rate (₹) *
            <input
              className="admin-input wide"
              type="number"
              min="0"
              step="0.01"
              required
              value={f.min_rate}
              onChange={set("min_rate")}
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

export function AdminDeliveryRates() {
  useDocumentTitle("Delivery Mapping");
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(null); // null | 'new' | a row
  const [msg, setMsg] = useState(null);
  const { data: deliveries } = useAsync(adminApi.deliveries);
  const { data: couriers } = useAsync(adminApi.couriers);
  const { data, error } = useAsync(adminApi.deliveryRates, [tick]);

  const ready = deliveries && couriers;
  const saved = () => {
    setEditing(null);
    setTick((t) => t + 1);
  };
  const del = async (row) => {
    if (!window.confirm(`Delete this mapping (${row.delivery_code} / ${row.courier_code})?`)) return;
    setMsg(null);
    try {
      await adminApi.deleteDeliveryRate(row.id);
      setTick((t) => t + 1);
    } catch (e) {
      setMsg(e.message);
    }
  };

  return (
    <>
      <h2>Delivery &amp; Courier Mapping</h2>
      <p>
        <button
          className="btn btn-accent btn-sm"
          disabled={!ready}
          onClick={() => setEditing("new")}
        >
          + Add mapping
        </button>
      </p>
      {ready && (deliveries.length === 0 || couriers.length === 0) && (
        <Notice kind="error">Add at least one delivery and one courier first.</Notice>
      )}

      {editing && ready && (
        <RateForm
          key={editing === "new" ? "new" : editing.id}
          row={editing === "new" ? null : editing}
          deliveries={deliveries}
          couriers={couriers}
          onSaved={saved}
          onCancel={() => setEditing(null)}
        />
      )}
      {msg && <Notice kind="error">{msg}</Notice>}
      {error && <Notice kind="error">{error.message}</Notice>}

      {!data ? (
        <Loading />
      ) : data.length === 0 ? (
        <EmptyState title="No mappings yet">
          Use the button above to add one.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>Delivery</th>
                <th>Courier</th>
                <th>State</th>
                <th>Period</th>
                <th>Rate / kg</th>
                <th>Minimum</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.delivery_code}</strong>
                    <div className="small muted">{r.delivery_type}</div>
                  </td>
                  <td>{r.courier_name}</td>
                  <td>{r.state_name}</td>
                  <td>
                    {r.start_date} to {r.end_date}
                  </td>
                  <td>₹{r.rate_per_kg}</td>
                  <td>₹{r.min_rate}</td>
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