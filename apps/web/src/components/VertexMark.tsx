import { vertex } from "@t3tools/shared/vertexProduct";
import type { SVGProps } from "react";

export function VertexMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 96 96">
      <rect x="4" y="4" width="88" height="88" rx="21" fill={vertex.mark} />
      <g transform="translate(16 17)">
        <path fill="#fff" d="M1 12 14 4.5 32 15 50 4.5 63 12 32 30Z" />
        <path fill="#aaa" d="M1 15.5 30.5 32.5 30.5 60 1 43V32L20 43V37L1 26Z" />
        <path fill="#e4e4e4" d="M63 15.5 33.5 32.5 33.5 60 63 43V32L44 43V37L63 26Z" />
      </g>
    </svg>
  );
}
