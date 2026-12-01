---
name: remotion
description: >-
  Create, edit, animate, and render programmatic motion graphic videos, product demo reels,
  kinetic typography, and software showcase videos using Remotion (React-based video framework).
  Use this skill whenever the user asks to create, script, preview, or render animated videos,
  motion graphics, demo videos, or use Remotion.
---

# Remotion Video & Motion Graphics Skill

Remotion allows building videos programmatically using React, HTML5, CSS, and modern animations (springs, interpolation, canvas, SVG). It renders frame-by-frame using Chromium and encodes with FFmpeg into MP4, WebM, or GIF.

---

## 1. Quick Setup & Architecture

### Recommended Directory Structure
```text
video-project/
├── package.json
├── remotion.config.ts (or .js)
└── src/
    ├── index.ts              # Register Root
    ├── Root.tsx              # Defines Compositions & Stills
    ├── Composition.tsx       # Main Video Canvas
    ├── components/           # Motion Graphic Components
    │   ├── TitleCard.tsx
    │   ├── MockupFrame.tsx
    │   ├── FeatureHighlight.tsx
    │   └── CounterBadge.tsx
    └── assets/               # Audio, Images, SVGs, Logos
```

### Installation
```bash
npm install remotion react react-dom @remotion/cli @remotion/bundler
```

---

## 2. Core Remotion Primitives

### A. Root & Composition Definition (`src/Root.tsx`)
```tsx
import { Composition } from 'remotion';
import { MainVideo } from './Composition';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="MainVideo"
        component={MainVideo}
        durationInFrames={30 * 15} // 15 detik pada 30 fps = 450 frames
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{
          title: 'SIMPEL UINSSC',
          tagline: 'Sistem Informasi Sarpras Kampus Berbasis GIS'
        }}
      />
      {/* Format Portrait untuk Reels / TikTok / Shorts */}
      <Composition
        id="ShortsReel"
        component={MainVideo}
        durationInFrames={30 * 15}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};
```

### B. Sequence & AbsoluteFill (`src/Composition.tsx`)
Gunakan `<AbsoluteFill>` sebagai kanvas penuh (100% width & height) dan `<Sequence>` untuk mengatur timeline kemunculan elemen.
```tsx
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig, spring, interpolate } from 'remotion';

export const MainVideo = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#04140d', color: '#ffffff' }}>
      {/* Bagian 1: Intro Judul (0s - 4s / 120 frames) */}
      <Sequence from={0} durationInFrames={120}>
        <IntroScene />
      </Sequence>

      {/* Bagian 2: Demo Fitur GIS & SLA (3.5s - 10s / 195 frames) */}
      <Sequence from={105} durationInFrames={195}>
        <FeatureShowcase />
      </Sequence>

      {/* Bagian 3: Outro & Call to Action (9.5s - 15s / 165 frames) */}
      <Sequence from={285} durationInFrames={165}>
        <OutroScene />
      </Sequence>
    </AbsoluteFill>
  );
};
```

---

## 3. Motion Graphic Animation Patterns

### A. Spring Physics Animation (Smooth In-Out)
Gunakan `spring()` untuk animasi elastis dan organik:
```tsx
const frame = useCurrentFrame();
const { fps } = useVideoConfig();

// Skala membesar halus dari 0 ke 1 dengan bouncing
const scale = spring({
  frame,
  fps,
  config: {
    damping: 12,
    mass: 0.5,
    stiffness: 100
  }
});

// Opasitas muncul mulus
const opacity = interpolate(frame, [0, 20], [0, 1], {
  extrapolateRight: 'clamp'
});

return (
  <div style={{ transform: `scale(${scale})`, opacity }}>
    <h1>Sistem Informasi Terpadu</h1>
  </div>
);
```

### B. Kinetic Typography (Teks Masuk Bertingkat)
```tsx
const words = ['Cepat.', 'Akurat.', 'Transparan.'];

return (
  <div style={{ display: 'flex', gap: '20px' }}>
    {words.map((word, index) => {
      const delay = index * 15;
      const wordSpring = spring({
        frame: frame - delay,
        fps,
        config: { damping: 10 }
      });

      return (
        <span
          key={word}
          style={{
            transform: `translateY(${(1 - wordSpring) * 50}px)`,
            opacity: wordSpring,
            color: index === 0 ? '#10b981' : index === 1 ? '#c59235' : '#38bdf8'
          }}
        >
          {word}
        </span>
      );
    })}
  </div>
);
```

### C. Animated Number Counter (Statistik / Metrik)
```tsx
const totalReports = Math.round(
  interpolate(frame, [10, 60], [0, 1250], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  })
);

return <div className="counter-number">{totalReports.toLocaleString()}+ Laporan Tertangani</div>;
```

---

## 4. Audio & Background Music Sync

```tsx
import { Audio, staticFile } from 'remotion';

// Tambahkan audio latar dengan fade in / fade out
<Audio
  src={staticFile('audio/background-beat.mp3')}
  volume={(f) =>
    interpolate(f, [0, 30, 420, 450], [0, 0.6, 0.6, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp'
    })
  }
/>
```

---

## 5. Preview & Rendering Commands

### Pratinjau Interaktif (Remotion Studio)
Membuka antarmuka visual peramban lengkap dengan timeline bar, scrubber, dan inspektur props:
```bash
npx remotion preview src/index.ts
```

### Render Video Hasil Akhir (MP4)
```bash
# Render resolusi tinggi 1080p 60fps
npx remotion render src/index.ts MainVideo out/simpel_uinssc_demo.mp4 --codec=h264

# Render format GIF untuk preview cepat
npx remotion render src/index.ts MainVideo out/preview.gif

# Render format JPEG Still Frame tunggal (Poster/Thumbnail)
npx remotion still src/index.ts MainVideo out/thumbnail.jpg --frame=150
```
