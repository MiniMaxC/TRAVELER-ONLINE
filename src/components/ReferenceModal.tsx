import { useMemo, useState } from 'react';
import { ALL_CURRENCY_CODES, CITIES, FARES, ROUTES, sterlingToLocal } from '../engine';

interface ReferenceModalProps {
  initialCityId: string;
  onClose: () => void;
}

export function ReferenceModal({ initialCityId, onClose }: ReferenceModalProps) {
  const cityIds = useMemo(() => Object.keys(CITIES).sort(), []);
  const [cityId, setCityId] = useState<string>(initialCityId);
  const [sterling, setSterling] = useState<number>(60);

  const city = CITIES[cityId];
  const cityFares = FARES[cityId];
  const connected = useMemo(
    () => ROUTES.filter((r) => r.from === cityId || (r.bidirectional && r.to === cityId)),
    [cityId]
  );

  return (
    <div className="modal-backdrop">
      <div className="card modal-card modal-wide" style={{ maxHeight: '88vh', overflowY: 'auto' }}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>International Fares & Official Rates</h2>
          <button type="button" className="btn-danger-ghost" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="inline-controls" style={{ marginBottom: 12 }}>
          <label>
            <strong>City: </strong>
            <select value={cityId} onChange={(e) => setCityId(e.target.value)}>
              {cityIds.map((id) => (
                <option key={id} value={id}>
                  {CITIES[id].name}
                </option>
              ))}
            </select>
          </label>
          <span className="pill">{city.currency}</span>
        </div>

        <table>
          <thead>
            <tr>
              <th>Destination</th>
              <th>Mode</th>
              <th>Sterling</th>
              <th>Local ({city.currency})</th>
              <th>Steps</th>
            </tr>
          </thead>
          <tbody>
            {cityFares.routes.map((f, idx) => {
              const rt = connected.find(
                (r) => r.mode === f.mode && (r.to === f.to || r.from === f.to)
              );
              return (
                <tr key={idx}>
                  <td>{CITIES[f.to]?.name ?? f.to}</td>
                  <td>
                    <span className="pill">{f.mode}</span>
                  </td>
                  <td>£{f.sterling}</td>
                  <td>{f.local.toLocaleString()}</td>
                  <td>{rt ? rt.steps : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <h3 style={{ marginTop: 18 }}>
          Official Converter (£
          <input
            type="number"
            min={10}
            step={10}
            value={sterling}
            onChange={(e) => setSterling(Math.max(0, Number(e.target.value) || 0))}
            style={{ width: 70, marginLeft: 4 }}
          />
          )
        </h3>
        <div className="wallet-chips">
          {ALL_CURRENCY_CODES.map((code) => (
            <span key={code} className="wallet-chip">
              <strong>{code}</strong>: {sterlingToLocal(sterling, code).toLocaleString()}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
