// Fold lines and shadows are drawn in the same coordinates as each silhouette.
export function Fox() {
  return <svg viewBox="0 0 200 190" aria-hidden="true">
    <defs>
      <linearGradient id="fur" x2=".6" y2="1">
        <stop stopColor="#ffb056"/><stop offset="1" stopColor="#f46423"/>
      </linearGradient>
    </defs>
    <path fill="#d94a22" d="M96 164 36 157 9 117 15 61 73 126Z"/>
    <path fill="#ff8d38" d="M15 61 36 157 9 117Z"/>
    <path fill="#fff8eb" d="M15 61 45 95 25 104 9 117Z"/>
    <path fill="#ffc781" d="M15 61 25 104 45 95Z"/>
    <path fill="#f4742c" d="M49 172 95 79 147 172Z"/>
    <path fill="#cf471e" d="M49 172 100 134 147 172Z"/>
    <path fill="#fff8eb" d="M87 111 151 91 145 172 96 172Z"/>
    <path fill="#ffe0ac" d="M119 122 145 172 151 91Z"/>
    <path fill="#ff882e" d="M74 111 96 172 113 172 106 127Z"/>
    <path fill="#ad3b22" opacity=".42" d="M79 117 123 149 150 126 152 84Z"/>
    <g transform="rotate(7 116 85)">
      <path fill="url(#fur)" d="M50 77 40 13 96 43 139 43 188 9 181 80 186 99 119 139 44 102Z"/>
      <path fill="#bc4127" d="M51 31 88 48 57 69ZM178 28 147 48 176 69Z"/>
      <path fill="#ffb957" d="M40 13 96 43 85 51ZM188 9 139 43 148 51Z"/>
      <path fill="#fff2d9" d="M44 102 66 84 117 109 162 82 186 99 119 139Z"/>
      <path fill="#ffdbad" d="M44 102 117 109 119 139Z"/>
      <path fill="#ffce8f" d="M117 109 186 99 119 139Z" opacity=".35"/>
      <path fill="#ff9132" d="M95 43 139 43 117 111Z"/>
      <path fill="#ffac51" d="M95 43 117 43 117 111Z"/>
      <g fill="#382523">
        <ellipse cx="84" cy="83" rx="4.4" ry="6.5"/><ellipse cx="145" cy="81" rx="4.4" ry="6.5"/>
        <path d="M109 103 Q117 99 125 103 Q119 115 115 111Z"/>
      </g>
      <path fill="none" stroke="#64332a" strokeWidth="2.3" strokeLinecap="round" d="M117 109Q113 118 107 114M117 109Q121 118 127 113"/>
    </g>
  </svg>;
}

export function Crane() {
  return <svg viewBox="0 0 240 200" aria-hidden="true">
    <path fill="#267c68" d="M119 152 228 41 180 133Z"/>
    <path fill="#79dfb5" d="M119 152 228 41 160 118Z"/>
    <path fill="#146e62" d="M125 149 237 99 185 139Z"/>
    <path fill="#5bd6ad" d="M125 149 237 99 168 141Z"/>
    <path fill="#36977f" d="M69 145 40 59 101 121Z"/>
    <path fill="#8fe7c6" d="M40 59 66 84 90 143Z"/>
    <path fill="#217c6a" d="M5 92 40 59 55 76Z"/>
    <path fill="#ffb345" d="M5 92 30 69 36 82Z"/>
    <circle fill="#142f30" cx="41" cy="72" r="3"/>
    <path fill="#25917d" d="M66 134 110 102 172 138 111 175Z"/>
    <path fill="#acedd2" d="M66 134 111 139 111 175Z"/>
    <path fill="#5fcea7" d="M111 139 172 138 111 175Z"/>
    <g>
      <path fill="#a8f2d3" d="M82 135 93 8 161 133 111 149Z"/>
      <path fill="#69d4ad" d="M93 8 161 133 111 149Z"/>
      <path fill="#38ae90" d="M93 8 161 133 146 121Z"/>
      <path fill="#c2ffe7" d="M82 135 93 8 91 118Z"/>
    </g>
  </svg>;
}

export function Star() {
  return <svg viewBox="0 0 100 100" aria-hidden="true">
    <path fill="#ffdf76" d="M50 4 64 35 98 39 73 63 78 95 50 79 20 94 26 61 2 38 36 34Z"/>
    <path fill="#edb63c" d="M50 4 64 35 50 53 98 39 73 63 50 53 78 95 50 79 50 53 20 94 26 61 50 53 2 38 36 34Z"/>
    <path fill="#fff1a1" d="M50 4 36 34 50 53ZM50 53 98 39 64 35Z"/>
  </svg>;
}

export function Butterfly() {
  return <svg viewBox="0 0 140 118" aria-hidden="true">
    <path fill="#679bef" d="M70 66 14 82 42 111 70 84 107 108 131 72Z"/>
    <path fill="#b2dfff" d="M70 66 14 82 42 111ZM70 66 107 108 131 72Z"/>
    <path fill="#94bdff" d="M70 83 12 64 3 5 53 24 70 62 94 17 138 6 133 58Z"/>
    <path fill="#c6d6ff" d="M3 5 53 24 70 62 94 17 138 6 70 83Z"/>
    <path fill="#548be6" d="M3 5 70 83 40 62ZM138 6 70 83 99 62Z"/>
    <path fill="#4976d3" d="M63 51 70 57 78 50 70 96Z"/>
  </svg>;
}
