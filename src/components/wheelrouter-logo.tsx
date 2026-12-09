import { useId } from 'react'

type WheelRouterMarkProps = {
  className?: string
  size?: number
}

/** Approved Velocity mark: a tilted tyre with three routing/speed cuts. */
export function WheelRouterMark({ className = '', size = 24 }: WheelRouterMarkProps) {
  const maskId = `wheelrouter-velocity-${useId()}`

  return (
    <svg
      aria-hidden="true"
      className={`wheelrouter-mark ${className}`.trim()}
      height={size}
      viewBox="0 0 128 128"
      width={size}
    >
      <defs>
        <mask id={maskId}>
          <rect width="128" height="128" fill="white" />
          <path d="M0 44H46M0 64H37M0 84H41" stroke="black" strokeWidth="6" />
        </mask>
      </defs>
      <g transform="translate(14 0) skewX(-12)">
        <path
          d="M64 14a50 50 0 1 1 0 100a50 50 0 1 1 0-100ZM64 38a26 26 0 1 0 0 52a26 26 0 1 0 0-52Z"
          fill="#f06424"
          fillRule="evenodd"
          mask={`url(#${maskId})`}
        />
      </g>
    </svg>
  )
}
