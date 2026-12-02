import type { Figure as FigureSpec, GridFigure, MatrixCell, ShapeKind } from "@/lib/bank/types";

const INK = "#151B33";

function shapePath(kind: ShapeKind, r: number): JSX.Element | string {
  const poly = (n: number, offset = -Math.PI / 2, rad = r) =>
    Array.from({ length: n }, (_, i) => {
      const a = offset + (i * 2 * Math.PI) / n;
      return `${(rad * Math.cos(a)).toFixed(2)},${(rad * Math.sin(a)).toFixed(2)}`;
    }).join(" ");
  switch (kind) {
    case "square": return poly(4, -Math.PI / 4, r * 1.05);
    case "diamond": return poly(4, -Math.PI / 2, r * 1.15);
    case "triangle": return poly(3, -Math.PI / 2, r * 1.15);
    case "pentagon": return poly(5);
    case "hexagon": return poly(6, 0);
    case "star":
      return Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.45 : r * 1.1;
        return `${(rr * Math.cos(a)).toFixed(2)},${(rr * Math.sin(a)).toFixed(2)}`;
      }).join(" ");
    case "cross": {
      const t = r * 0.38;
      return `${-t},${-r} ${t},${-r} ${t},${-t} ${r},${-t} ${r},${t} ${t},${t} ${t},${r} ${-t},${r} ${-t},${t} ${-r},${t} ${-r},${-t} ${-t},${-t}`;
    }
    case "arrow":
      return `0,${-r * 1.1} ${r * 0.85},${-r * 0.1} ${r * 0.35},${-r * 0.1} ${r * 0.35},${r} ${-r * 0.35},${r} ${-r * 0.35},${-r * 0.1} ${-r * 0.85},${-r * 0.1}`;
    default:
      return "";
  }
}

function Shape({ cell, x, y, r, uid }: { cell: MatrixCell; x: number; y: number; r: number; uid: string }) {
  const fill = cell.fill === "solid" ? INK : cell.fill === "striped" ? `url(#stripe-${uid})` : cell.fill === "dotted" ? `url(#dots-${uid})` : "white";
  const common = { fill, stroke: INK, strokeWidth: 1.6, strokeLinejoin: "round" as const };
  const pts = shapePath(cell.shape, r);
  return (
    <g transform={`translate(${x} ${y}) rotate(${cell.rotation})`}>
      {cell.shape === "circle" ? <circle r={r} {...common} /> : <polygon points={pts as string} {...common} />}
    </g>
  );
}

function positions(count: number, size: number): [number, number][] {
  const c = size / 2;
  const o = size * 0.22;
  switch (count) {
    case 1: return [[c, c]];
    case 2: return [[c - o, c], [c + o, c]];
    case 3: return [[c, c - o], [c - o, c + o * 0.8], [c + o, c + o * 0.8]];
    default: return [[c - o, c - o], [c + o, c - o], [c - o, c + o], [c + o, c + o]];
  }
}

function CellSvg({ cell, size, uid }: { cell: MatrixCell; size: number; uid: string }) {
  const base = cell.count === 1 ? size * 0.3 : cell.count === 2 ? size * 0.18 : size * 0.14;
  const r = base * [0.6, 0.85, 1.1][cell.size];
  return (
    <>
      {positions(cell.count, size).map(([x, y], i) => (
        <Shape key={i} cell={cell} x={x} y={y} r={r} uid={uid} />
      ))}
    </>
  );
}

function Defs({ uid }: { uid: string }) {
  return (
    <defs>
      <pattern id={`stripe-${uid}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="5" height="5" fill="white" />
        <line x1="0" y1="0" x2="0" y2="5" stroke={INK} strokeWidth="2.2" />
      </pattern>
      <pattern id={`dots-${uid}`} width="5" height="5" patternUnits="userSpaceOnUse">
        <rect width="5" height="5" fill="white" />
        <circle cx="2.5" cy="2.5" r="1.1" fill={INK} />
      </pattern>
    </defs>
  );
}

function GridSvg({ g, size, uid }: { g: GridFigure; size: number; uid: string }) {
  const n = 4;
  const cellSize = (size - 8) / n;
  const w = (Math.max(...g.cells.map((c) => c[1])) + 1) * cellSize;
  const h = (Math.max(...g.cells.map((c) => c[0])) + 1) * cellSize;
  const ox = (size - w) / 2;
  const oy = (size - h) / 2;
  return (
    <g>
      {g.cells.map(([r, c], i) => (
        <rect key={i} x={ox + c * cellSize} y={oy + r * cellSize} width={cellSize} height={cellSize} fill="#C5CAFF" stroke={INK} strokeWidth={1.6} />
      ))}
      <circle cx={ox + g.marker[1] * cellSize + cellSize / 2} cy={oy + g.marker[0] * cellSize + cellSize / 2} r={cellSize * 0.22} fill={INK} />
    </g>
  );
}

export default function Figure({ spec, size = 120, uid }: { spec: FigureSpec; size?: number; uid: string }) {
  if (spec.kind === "matrix") {
    const cs = size / 3;
    return (
      <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: size * 1.4 }} role="img" aria-label="3 by 3 figure matrix with one missing cell" className="mx-auto">
        <Defs uid={uid} />
        {spec.cells.map((cell, i) => {
          const x = (i % 3) * cs, y = Math.floor(i / 3) * cs;
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <rect x={1} y={1} width={cs - 2} height={cs - 2} rx={4} fill={cell ? "white" : "#EEF0FF"} stroke="#DADDE9" />
              {cell ? <CellSvg cell={cell} size={cs} uid={uid} /> : <text x={cs / 2} y={cs / 2 + 8} textAnchor="middle" fontSize={cs * 0.38} fontWeight={700} fill="#6461F1">?</text>}
            </g>
          );
        })}
      </svg>
    );
  }
  if (spec.kind === "cell") {
    return (
      <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: size }} role="img" aria-label="figure option" className="mx-auto">
        <Defs uid={uid} />
        <CellSvg cell={spec.cell} size={size} uid={uid} />
      </svg>
    );
  }
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: size }} role="img" aria-label={spec.label ?? "shape figure"} className="mx-auto">
      <GridSvg g={spec.grid} size={size} uid={uid} />
    </svg>
  );
}
