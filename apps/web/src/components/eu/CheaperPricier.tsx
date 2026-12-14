// „По-евтино или по-скъпо от Европа?“: the price levels (EU = 100) of the food categories turned into plain
// sentences, split into two lists. Direction is carried by the heading, an arrow and the words, not by
// colour alone (red #b91c1c and green #166534 are both ≥ 4.5:1 on their light backgrounds).
export interface LevelRow {
  name: string;
  /** Bulgaria's price level, EU27 = 100 */
  bg: number;
}

/** within ±SAME of 100 is called "about the EU average" */
const SAME = 3;

function Item({ row }: { row: LevelRow }) {
  const diff = Math.round(row.bg - 100);
  const word = diff > 0 ? "по-скъпо" : "по-евтино";
  return (
    <li className="flex items-baseline justify-between gap-3 border-b border-line py-2 last:border-b-0">
      <span>{row.name}</span>
      <span className="tabular shrink-0 font-bold whitespace-nowrap">
        с {Math.abs(diff)} % {word}
      </span>
    </li>
  );
}

export function CheaperPricier({ rows, year }: { rows: LevelRow[]; year: string }) {
  const cheaper = rows.filter((r) => r.bg < 100 - SAME).sort((a, b) => a.bg - b.bg);
  const pricier = rows.filter((r) => r.bg > 100 + SAME).sort((a, b) => b.bg - a.bg);
  const same = rows.filter((r) => Math.abs(r.bg - 100) <= SAME);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl bg-best p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-lg font-bold text-primary">
            <span aria-hidden="true">↓</span> По-евтино в България
          </h3>
          {cheaper.length ? (
            <ul className="mt-2">
              {cheaper.map((r) => (
                <Item key={r.name} row={r} />
              ))}
            </ul>
          ) : (
            <p className="mt-2">Няма такива категории.</p>
          )}
        </div>
        <div className="rounded-2xl bg-red-50 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-lg font-bold text-up">
            <span aria-hidden="true">↑</span> По-скъпо в България
          </h3>
          {pricier.length ? (
            <ul className="mt-2">
              {pricier.map((r) => (
                <Item key={r.name} row={r} />
              ))}
            </ul>
          ) : (
            <p className="mt-2">Няма такива категории.</p>
          )}
        </div>
      </div>
      {same.length > 0 && (
        <p>
          Колкото средното за ЕС: {same.map((r) => r.name.toLowerCase()).join(", ")}.
        </p>
      )}
      <p className="text-sm text-muted">
        Сравнение със средните цени в Европейския съюз през {year}, за едни и същи продукти.
      </p>
    </div>
  );
}
