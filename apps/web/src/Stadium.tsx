export default function Stadium({ day }: { day: boolean }) {
  const sky = day ? ['#a3d7d9', '#fff2c0'] : ['#071530', '#325496'],
    frame = day ? '#39726c' : '#0d1c35'
  return (
    <svg
      className="stadium"
      viewBox="0 0 820 300"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          {sky.map((c, i) => (
            <stop key={c} offset={i * 0.68} stopColor={c} />
          ))}
        </linearGradient>
        <linearGradient id="veil">
          <stop stopColor="var(--hero)" />
          <stop offset=".5" stopColor="var(--hero)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="#efffff" stopOpacity=".86" />
          <stop offset="1" stopColor="#b7eaff" stopOpacity="0" />
        </radialGradient>
        <pattern
          id="grass"
          width="78"
          height="100"
          patternUnits="userSpaceOnUse"
          patternTransform="skewX(-36)"
        >
          <rect width="78" height="100" fill={day ? '#79ad64' : '#357c56'} />
          <rect width="39" height="100" fill={day ? '#8cbf69' : '#439465'} />
        </pattern>
        <pattern id="fans" width="51" height="17" patternUnits="userSpaceOnUse">
          {Array.from({ length: 47 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 7.34) % 51}
              cy={(i * 13.77) % 17}
              r={i % 3 === 2 ? 1.2 : 0.85}
              fill={['#fff', '#f9af4b', '#67acfa', '#cadbdf', '#7b8abb'][i % 5]}
            />
          ))}
        </pattern>
      </defs>
      <path fill="url(#sky)" d="M0 0h820v300H0z" />
      {day ? (
        <>
          <circle cx="584" cy="116" r="56" fill="#fff7cf" />
          <path
            fill="white"
            opacity=".65"
            d="M329 80q48-13 58-10q36-40 66-5l95 15zm271-33q32-36 69-11l91 11z"
          />
        </>
      ) : (
        Array.from({ length: 85 }, (_, i) => (
          <circle
            key={i}
            fill="white"
            opacity={(i % 7) / 9}
            r={(i % 3) * 0.36}
            cx={(i * 121.78) % 820}
            cy={(i * 41.765) % 155}
          />
        ))
      )}
      {Array.from({ length: 66 }, (_, i) => (
        <rect
          key={i}
          x={i * 13}
          y={150 + Math.cos(i * 76) * 18}
          width={17}
          height="65"
          fill={day ? '#83aba2' : '#182f54'}
        />
      ))}
      {(
        [
          [310, 65, -13, 0.78],
          [715, 25, 13, 1],
        ] as const
      ).map(([x, y, r, s]) => (
        <g key={x} transform={'translate(' + x + ' ' + y + ') rotate(' + r + ') scale(' + s + ')'}>
          <path
            d="M-10 210L-4 34H4L10 210M-34 30L0 63 34 30"
            fill="none"
            stroke={frame}
            strokeWidth="5"
          />
          {!day && <path d="M-40 10L-274 258H76L42 10" fill="#c8faff" opacity=".08" />}
          <rect x="-47" width="94" height="42" fill={frame} />
          {Array.from({ length: 36 }, (_, i) => (
            <rect
              key={i}
              x={(i % 9) * 10 - 44}
              y={Math.floor(i / 9) * 10 + 2}
              width="8"
              height="8"
              fill={day ? '#e3f2e6' : '#f2ffff'}
            />
          ))}
          {!day && <ellipse cy="21" rx="113" ry="79" fill="url(#glow)" />}
        </g>
      ))}
      <path d="M0 62Q480 274 820 107V300H0Z" fill={frame} />
      <path d="M0 62Q480 274 820 107V300H0Z" fill="url(#fans)" opacity=".8" />
      {[0, 32, 59].map((v, i) => (
        <g key={v}>
          <path
            d={
              'M0 ' +
              (62 + v) +
              'Q480 ' +
              (274 + v * 0.64) +
              ' 820 ' +
              (107 + v) +
              'v12Q480 ' +
              (286 + v * 0.64) +
              ' 0 ' +
              (74 + v) +
              'Z'
            }
            fill={frame}
          />
          <path
            d={'M0 ' + (62 + v) + 'Q480 ' + (274 + v * 0.64) + ' 820 ' + (107 + v)}
            fill="none"
            stroke={i === 1 ? '#7ec5ff' : '#f7f5d8'}
            strokeWidth={i === 0 ? 4 : 2}
          />
        </g>
      ))}
      {Array.from({ length: 22 }, (_, i) => {
        const t = i / 21,
          x = 960 * t - 140 * t * t,
          y = 62 + 424 * t - 379 * t * t
        return (
          <g key={i}>
            <path d={'M' + x + ' ' + y + 'v-18'} stroke="#eee" />
            <path
              d={'M' + x + ' ' + (y - 18) + 'l11 2-11 5'}
              fill={['#ffb239', '#6799ff', '#f2f3e7'][i % 3]}
            />
          </g>
        )
      })}
      <ellipse
        cx="526"
        cy="304"
        rx="408"
        ry="76"
        fill="url(#grass)"
        stroke="#fcf9de"
        strokeWidth="3"
      />
      <ellipse
        cx="526"
        cy="286"
        rx="166"
        ry="33"
        stroke="#faffcf"
        strokeDasharray="6 6"
        fill="none"
      />
      <path d="M514 260h24l8 39h-40Z" fill="#d5b981" />
      <path d="M510 265h31m-38 29h45" stroke="white" strokeWidth="2" />
      {[
        [462, 241],
        [598, 255],
        [393, 276],
        [644, 287],
        [746, 239],
        [519, 263],
        [541, 291],
        [530, 251],
        [495, 284],
        [336, 252],
      ].map(([x, y], i) => (
        <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
          <ellipse rx="7" ry="1.3" fill="#193b34" opacity=".6" />
          <path
            d="M-2 0L0-8 2 0"
            stroke={i === 5 || i === 6 ? '#1257c9' : '#ffd035'}
            strokeWidth="3"
          />
          <circle cy="-10" r="2" fill={frame} />
        </g>
      ))}
      <path d="M0 0h820v300H0z" fill="url(#veil)" />
    </svg>
  )
}
