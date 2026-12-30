import type { Dataset } from '../db/schema';

export function Trackers({ data }: { data: Dataset }) {
  const groups = new Map<string, typeof data.measurements>();
  for (const measurement of data.measurements) {
    const group = groups.get(measurement.normalizedName) ?? [];
    group.push(measurement);
    groups.set(measurement.normalizedName, group);
  }
  if (!groups.size) return null;
  return (
    <section className="trackers" aria-labelledby="trackers-title">
      <h2 className="group-title" id="trackers-title">
        Trackers
      </h2>
      <div className="tracker-list">
        {[...groups].map(([name, readings]) => {
          const sorted = [...readings].sort(
            (a, b) => b.recordedAt.localeCompare(a.recordedAt) || b.readingIndex - a.readingIndex,
          );
          const latest = sorted[0];
          return (
            <details className="tracker-card" key={name}>
              <summary aria-label={`${latest.name} measurement history`}>
                <strong>{latest.name}</strong>
                <span>
                  {latest.valueText}
                  {latest.unit ? ` ${latest.unit}` : ''}
                </span>
              </summary>
              <ol aria-label={`${latest.name} measurements`}>
                {sorted.map((reading) => (
                  <li key={reading.id}>
                    <time dateTime={reading.recordedAt}>
                      {new Date(reading.recordedAt).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </time>
                    <span>
                      {reading.valueText}
                      {reading.unit ? ` ${reading.unit}` : ''}
                    </span>
                  </li>
                ))}
              </ol>
            </details>
          );
        })}
      </div>
    </section>
  );
}
