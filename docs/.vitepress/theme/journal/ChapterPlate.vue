<script setup lang="ts">
import { computed } from 'vue';
import { useData } from 'vitepress';

const { page } = useData();
const scene = computed(() => {
  const path = page.value.relativePath.replace(/^en\//, '');
  if (/^(design|guide\/(service-worker|sw-operations|troubleshooting|deployment))/.test(path))
    return 'light';
  if (/^(experience|changelog|guide\/(index|introduction|recovery-lab))/.test(path)) return 'whale';
  if (/^(api|reference|guide\/(configuration|runtime-events|url-preview))/.test(path))
    return 'buoy';
  return 'sail';
});
</script>

<template>
  <svg class="rf-plate" viewBox="0 0 340 180" fill="none" aria-hidden="true" :key="scene">
    <defs>
      <linearGradient id="tide-ink">
        <stop stop-color="white" stop-opacity="0" />
        <stop offset=".26" stop-color="white" />
        <stop offset=".81" stop-color="white" />
        <stop offset="1" stop-color="white" stop-opacity="0" />
      </linearGradient>
      <mask id="tide-mist"><rect width="340" height="180" fill="url(#tide-ink)" /></mask>
      <pattern
        id="tide-etch"
        width="3"
        height="3"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(29)"
      >
        <path d="M1 0v3" stroke="currentColor" stroke-width=".95" />
      </pattern>
      <pattern id="tide-screen" width="4" height="4" patternUnits="userSpaceOnUse">
        <circle r=".65" cx="1" cy="1" fill="currentColor" />
        <circle r=".65" cx="3" cy="3" fill="currentColor" />
      </pattern>
      <path
        id="tide-coast"
        d="M6 122l43-24 5 2 19-10 14 4 22-13 15 1 37 21 21-4 15 3 34-21 7 2 16-10 23 11 9-3 43 20 13 21z"
      />
      <path id="tide-foam" d="M0 123Q41 119 68 121T139 124T220 121T340 119" />
    </defs>
    <g mask="url(#tide-mist)" stroke="currentColor" stroke-width=".7">
      <path d="M8 91H119m-49-8h37m15-16h77m-54 3h40m39-11h107M0 98h77m188-36h51" opacity=".35" />
      <path
        d="M103 130a95 95 0 1 1 187 0M89 130a109 109 0 0 1 222-15"
        stroke-dasharray="1 4"
        opacity=".5"
      />
      <path d="M10 117 Q100 34 345 61" opacity=".17" />
      <circle cx="252" cy="60" r="30" fill="var(--rf-signal)" stroke="none" />
      <path d="M221 69h63m-61 4h61m-55 4h46m-46 4h46m-46 4h46" stroke="var(--vp-c-bg)" />
      <use href="#tide-coast" fill="var(--vp-c-bg)" opacity=".95" />
      <use href="#tide-coast" fill="url(#tide-screen)" opacity=".6" />
      <path
        d="M-4 113l70-14 18 7 38-14 28 19 47 4 42-17 7 5 37-14 58 16v17H-4Z"
        fill="var(--vp-c-bg)"
      />
      <path
        d="M-4 113l70-14 18 7 38-14 28 19 47 4 42-17 7 5 37-14 58 16v17H-4Z"
        fill="url(#tide-etch)"
        opacity=".42"
      />
      <path
        d="M0 122l65-10 11 3 28-3 36 7 71-1 21-7 18 1 10-5 36-8 47 7v15z"
        fill="currentColor"
        opacity=".24"
      />
      <path
        class="birds"
        d="M68 53q8-1 12 4q1-6 9-9M93 44q5 1 7 4q2-4 6-5m9 18q4-1 7 3q0-5 5-6"
        stroke-width="1.65"
        stroke-linecap="round"
      />
    </g>
    <g v-if="scene === 'sail'" class="skiff" stroke="currentColor" stroke-linejoin="round">
      <path d="M113 116Q156 122 239 112l-12 12-88 3-16-4z" fill="currentColor" />
      <path d="M128 119q56 5 102-3" stroke="var(--vp-c-bg)" />
      <path d="M171 19l3 101m-5-92-52 89m58-79 60 76m-96 1v-6l26-2v10" stroke-width="1.3" />
      <path d="M171 18l-21 7 21 1" fill="var(--rf-signal)" stroke="none" />
      <path d="M168 34Q151 87 123 111Q144 103 168 104Z" fill="var(--vp-c-bg)" />
      <path d="M167 54Q151 97 124 111q16-7 43-7Z" fill="url(#tide-etch)" />
      <path
        d="M175 21Q227 62 225 106Q198 103 175 112Q185 60 175 21Z"
        fill="var(--vp-c-bg)"
        stroke-width="1.35"
      />
      <path d="M175 21Q227 62 225 106Q215 104 207 105Q219 76 175 21" fill="currentColor" />
      <path
        d="M175 21Q216 73 207 105L180 111Q199 72 175 21Z"
        fill="url(#tide-etch)"
        stroke="none"
      />
      <path
        d="M180 55q12-6 24-2m-24 16q22-6 33-3m-34 18q18-7 40-5m-40 18q19-8 45-4"
        stroke-width=".65"
      />
      <path d="M196 112h17v5h-17z" fill="currentColor" />
    </g>
    <g v-else-if="scene === 'light'" stroke="currentColor" stroke-linejoin="round">
      <path d="m180 43-117 5 1-17z" fill="var(--rf-signal)" opacity=".18" stroke="none" />
      <path
        d="M74 125l20-7 24-11 9 1 16-11h11l7-7 23-2 23 7 6 9 13 2 7 8 39 9Z"
        fill="currentColor"
      />
      <path
        d="M85 121l35-11 2 5 26-16-10 18 15-14 2 5 14-13-3 18 10-13 8 13-3-19 17 12-3-9 18 14-1 6 15-5 6 9"
        fill="url(#tide-etch)"
        stroke="var(--vp-c-bg)"
        stroke-width="1.2"
      />
      <path d="M163 97l7-51h16l8 51z" fill="var(--vp-c-bg)" />
      <path d="m180 47 4 49h10l-8-49" fill="url(#tide-etch)" />
      <path d="m169 57 19 8 1 10-22-9-2 10 26 11 2 10-29-12" fill="currentColor" />
      <path d="M166 45h24v6h-24zm4-1V32l8-7 8 7v12m-8-19v-7" fill="currentColor" />
      <path d="M171 34h14v10h-14z" fill="var(--rf-signal)" />
      <path d="M175 33v11m6-11v11m-17-3v8h28v-8zh28M149 99V85h17v12" fill="var(--vp-c-bg)" />
      <path d="m144 86 12-9 11 9zm8 4h4v8h-4z" fill="currentColor" />
    </g>
    <g
      v-else-if="scene === 'buoy'"
      class="skiff"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path
        d="M179 46a13 13 0 1 1 21 5M171 39a21 21 0 1 1 38 13M161 36a31 31 0 1 1 57 19"
        stroke-dasharray="23 4 8 3"
        opacity=".55"
      />
      <g transform="rotate(7 180 118)" stroke-width="1.7">
        <path d="M132 106q44 6 98-1l-10 18h-77zM146 106l11-10 50-1 13 10" fill="currentColor" />
        <path d="M139 112q40 4 83-1" stroke="var(--vp-c-bg)" />
        <path d="M165 96l10-45h14l10 45m-30-17 24-14h-20l22 15-28 1 27 14h-28l26-29m-10-13V24" />
        <path d="M163 52h38v4h-38z" fill="currentColor" />
        <path d="M164 50V40h36v10m-30-9v11m24-11v11" />
        <path d="M178 42v-9q4-6 8 0v9zM180 22l-16 4 16 4" fill="var(--rf-signal)" stroke="none" />
        <path d="M151 96h60v10h-60z" fill="var(--rf-signal)" />
      </g>
    </g>
    <g v-else stroke="currentColor" stroke-linecap="round">
      <path
        d="M150 128C164 90 151 94 117 83Q75 67 78 36Q104 48 128 47Q159 47 178 75Q188 48 224 48Q250 48 271 30Q271 61 245 77C210 94 195 83 211 126Z"
        fill="currentColor"
      />
      <path
        d="M80 39Q104 60 141 55Q165 57 177 81Q187 59 218 55Q252 55 269 34Q243 69 219 68Q186 73 182 111Q175 80 140 73Q92 70 80 39"
        fill="url(#tide-screen)"
        stroke="var(--vp-c-bg)"
      />
      <path
        d="M82 43Q116 79 149 68T180 109M90 49Q105 55 130 58T170 78M109 60q45-4 59 23M267 40Q244 68 213 62Q187 66 181 93M259 55Q240 70 220 72T189 101m13-16q-10 17-2 36m-35-26q1 11-4 18m12-5-2 9"
        stroke="var(--vp-c-bg)"
        stroke-width="1.35"
      />
      <path d="M96 78v12m6-8v10m7-3v9m31-3v6m80-9v7m21-16v12m5-13v5m-15 6v13" opacity=".64" />
    </g>
    <g mask="url(#tide-mist)" stroke="currentColor" stroke-linecap="round">
      <path
        d="M0 123Q41 119 68 121T139 124T220 121T340 119V180H0Z"
        fill="var(--vp-c-bg)"
        stroke="none"
      />
      <use href="#tide-foam" stroke-width="1.5" />
      <g class="wake">
        <use
          v-for="i in 12"
          :key="i"
          href="#tide-foam"
          :transform="'translate(' + (((i * 13) % 29) - 14) + ' ' + i * 3 + ')'"
          :stroke-dasharray="i % 2 ? '23 6 3 7 38 11 4 3' : '37 15 11 3 23 10'"
          :opacity="1 - i / 13"
        />
      </g>
      <path
        d="M111 128h65m-26 4h55m-72 6h46m-12 5h17m-7 6h11m-69-15h7m79-7h31m-49 15h15"
        stroke-width="2"
      />
      <path
        d="M232 127h23m6 0h10m-40 5h24m-18 6h9m5 0h7m-20 5h3"
        stroke="var(--rf-signal)"
        stroke-width="1.6"
      />
    </g>
  </svg>
</template>

<style scoped>
.rf-plate {
  color: var(--rf-accent);
  display: block;
  overflow: visible;
}
@media (prefers-reduced-motion: no-preference) {
  .skiff {
    transform-origin: 54% 69%;
    animation: rock 3.6s ease-in-out 1;
  }
  .wake {
    animation: swell 2.8s ease-out both;
  }
  .birds {
    transition: transform 1.1s ease;
  }
  .rf-plate:hover .birds {
    transform: translate(15px, -13px);
  }
}
@keyframes rock {
  0%,
  100% {
    transform: rotate(0);
  }
  30% {
    transform: rotate(-3deg) translateY(-3px);
  }
  70% {
    transform: rotate(2deg);
  }
}
@keyframes swell {
  from {
    transform: translateX(-12px);
  }
  to {
    transform: none;
  }
}
</style>
