import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
  spring,
  interpolate,
} from 'remotion';

export const SimpelDemo: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#03100a',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        color: '#ffffff',
        overflow: 'hidden',
      }}
    >
      {/* Background Animated Gradient Mesh */}
      <BackgroundEffect frame={frame} />

      {/* SCENE 1: Brand & Logo Reveal (0 - 115 frames / 0s - 3.8s) */}
      <Sequence from={0} durationInFrames={120}>
        <SceneIntro frame={frame} fps={fps} />
      </Sequence>

      {/* SCENE 2: Geofencing GIS 5 Kawasan (110 - 235 frames / 3.6s - 7.8s) */}
      <Sequence from={115} durationInFrames={125}>
        <SceneGeofencing frame={frame - 115} fps={fps} />
      </Sequence>

      {/* SCENE 3: SLA Pipeline & Disposisi WhatsApp (230 - 345 frames / 7.6s - 11.5s) */}
      <Sequence from={235} durationInFrames={115}>
        <SceneSlaWorkflow frame={frame - 235} fps={fps} />
      </Sequence>

      {/* SCENE 4: Closing Impact & CTA (340 - 450 frames / 11.3s - 15.0s) */}
      <Sequence from={345} durationInFrames={105}>
        <SceneClosing frame={frame - 345} fps={fps} />
      </Sequence>

      {/* Top Header Watermark (Persisten) */}
      <div
        style={{
          position: 'absolute',
          top: 36,
          left: 60,
          right: 60,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          zIndex: 100,
          opacity: interpolate(frame, [0, 30], [0, 0.9], { extrapolateRight: 'clamp' }),
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              backgroundColor: '#005a36',
              border: '1.5px solid #c59235',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 900,
              color: '#f6d27e',
              fontSize: 18,
            }}
          >
            S
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: 1.2, color: '#f6d27e' }}>
              SIMPEL UINSSC
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', letterSpacing: 0.5 }}>
              Sistem Informasi Sarpras Kampus Siber
            </div>
          </div>
        </div>

        <div
          style={{
            padding: '6px 16px',
            borderRadius: 20,
            background: 'rgba(0, 90, 54, 0.4)',
            border: '1px solid rgba(197, 146, 53, 0.5)',
            fontSize: 12,
            fontWeight: 700,
            color: '#f6d27e',
            letterSpacing: 1,
            textTransform: 'uppercase',
          }}
        >
          Proyek Magang Kerja Praktik 2026
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ----------------------------------------------------
// KOMPONEN LATAR BELAKANG DINAMIS
// ----------------------------------------------------
const BackgroundEffect: React.FC<{ frame: number }> = ({ frame }) => {
  const rotation = frame * 0.2;
  const pulse = Math.sin(frame * 0.05) * 0.15 + 1;

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {/* Radial Gradient Glow Pusat */}
      <div
        style={{
          position: 'absolute',
          width: 1200,
          height: 1200,
          left: '50%',
          top: '50%',
          transform: `translate(-50%, -50%) scale(${pulse}) rotate(${rotation}deg)`,
          background: 'radial-gradient(circle, rgba(0, 90, 54, 0.35) 0%, rgba(4, 20, 13, 0.8) 50%, rgba(3, 16, 10, 1) 80%)',
          filter: 'blur(60px)',
          opacity: 0.85,
        }}
      />
      {/* Grid Pattern Digital */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(197, 146, 53, 0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(197, 146, 53, 0.04) 1px, transparent 1px)',
          backgroundSize: '60px 60px',
          opacity: 0.7,
        }}
      />
    </AbsoluteFill>
  );
};

// ----------------------------------------------------
// SCENE 1: OPENING LOGO & BRAND
// ----------------------------------------------------
const SceneIntro: React.FC<{ frame: number; fps: number }> = ({ frame, fps }) => {
  const scale = spring({ frame, fps, config: { damping: 12, mass: 0.6 } });
  const opacity = interpolate(frame, [0, 25, 100, 115], [0, 1, 1, 0]);

  return (
    <AbsoluteFill
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        opacity,
      }}
    >
      <div
        style={{
          transform: `scale(${scale})`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          padding: '0 40px',
        }}
      >
        {/* Emblem Lambang */}
        <div
          style={{
            width: 120,
            height: 120,
            borderRadius: 30,
            background: 'linear-gradient(135deg, #005a36 0%, #064e3b 100%)',
            border: '3px solid #c59235',
            boxShadow: '0 0 50px rgba(197, 146, 53, 0.4), inset 0 0 20px rgba(246, 210, 126, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 54,
            fontWeight: 900,
            color: '#f6d27e',
            marginBottom: 28,
          }}
        >
          S
        </div>

        <div
          style={{
            display: 'inline-block',
            padding: '6px 20px',
            borderRadius: 30,
            background: 'rgba(197, 146, 53, 0.15)',
            border: '1px solid rgba(197, 146, 53, 0.4)',
            color: '#f6d27e',
            fontSize: 14,
            fontWeight: 800,
            letterSpacing: 2,
            textTransform: 'uppercase',
            marginBottom: 16,
          }}
        >
          Sistem Informasi Resmi Kampus
        </div>

        <h1
          style={{
            fontSize: 78,
            fontWeight: 900,
            margin: '0 0 16px 0',
            letterSpacing: 2,
            background: 'linear-gradient(135deg, #ffffff 30%, #f6d27e 75%, #c59235 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            textShadow: '0 10px 40px rgba(0,0,0,0.6)',
          }}
        >
          SIMPEL UINSSC
        </h1>

        <p
          style={{
            fontSize: 26,
            color: '#e2e8f0',
            maxWidth: 900,
            margin: '0 0 10px 0',
            fontWeight: 600,
            lineHeight: 1.4,
          }}
        >
          Sistem Pengaduan &amp; Pemeliharaan Sarana Prasarana Kampus Berbasis Geofencing GIS
        </p>

        <p style={{ fontSize: 18, color: '#94a3b8', margin: 0, fontWeight: 500 }}>
          UIN Siber Syekh Nurjati Cirebon &bull; UPT TIK &amp; Bagian Umum Sarpras
        </p>
      </div>
    </AbsoluteFill>
  );
};

// ----------------------------------------------------
// SCENE 2: GEOFENCING GIS 5 KAWASAN
// ----------------------------------------------------
const SceneGeofencing: React.FC<{ frame: number; fps: number }> = ({ frame, fps }) => {
  const enterSpring = spring({ frame, fps, config: { damping: 14 } });
  const opacity = interpolate(frame, [0, 20, 105, 120], [0, 1, 1, 0]);

  const zones = [
    { name: 'Kampus Utama', points: '28 Titik Poligon' },
    { name: 'Gedung Cyber & ICT', points: '34 Titik Poligon' },
    { name: 'Kampus Seberang', points: '12 Titik Poligon' },
    { name: 'Pascasarjana & Mahad', points: '16 Titik Poligon' },
    { name: 'Lab Terpadu Saladara', points: '15 Titik Poligon' },
  ];

  return (
    <AbsoluteFill
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 80px',
        opacity,
      }}
    >
      <div
        style={{
          transform: `translateY(${(1 - enterSpring) * 60}px)`,
          textAlign: 'center',
          maxWidth: 1200,
          width: '100%',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            padding: '5px 16px',
            borderRadius: 20,
            background: 'rgba(16, 185, 129, 0.2)',
            border: '1px solid #10b981',
            color: '#34d399',
            fontSize: 13,
            fontWeight: 800,
            letterSpacing: 1.5,
            marginBottom: 12,
          }}
        >
          FITUR UNGGULAN 1
        </div>

        <h2 style={{ fontSize: 52, fontWeight: 900, margin: '0 0 12px 0', color: '#ffffff' }}>
          Geofencing Spasial Presisi 5 Kawasan
        </h2>
        <p style={{ fontSize: 20, color: '#94a3b8', margin: '0 0 40px 0' }}>
          Validasi otomatis titik koordinat GPS di perbatasan kampus guna mencegah aduan fiktif
        </p>

        {/* 5 Cards Horizontal Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            gap: 16,
            marginBottom: 36,
          }}
        >
          {zones.map((z, idx) => {
            const cardSpring = spring({
              frame: frame - idx * 6,
              fps,
              config: { damping: 12 },
            });
            return (
              <div
                key={z.name}
                style={{
                  transform: `scale(${Math.max(0, cardSpring)})`,
                  background: 'rgba(0, 90, 54, 0.25)',
                  border: '1.5px solid rgba(197, 146, 53, 0.5)',
                  borderRadius: 16,
                  padding: '24px 16px',
                  boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
                }}
              >
                <div style={{ fontSize: 28, marginBottom: 12 }}>📍</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#f6d27e', marginBottom: 6 }}>
                  {z.name}
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>{z.points}</div>
              </div>
            );
          })}
        </div>

        {/* GPS Radar Metric Bar */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.04)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: 12,
            padding: '14px 28px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 30,
            fontSize: 15,
            color: '#cbd5e1',
          }}
        >
          <div>
            <strong style={{ color: '#10b981' }}>Formula:</strong> Haversine &amp; Point-in-Polygon
          </div>
          <div>&bull;</div>
          <div>
            <strong style={{ color: '#c59235' }}>Toleransi Radius:</strong> Maksimal 15 Meter
          </div>
          <div>&bull;</div>
          <div>
            <strong style={{ color: '#38bdf8' }}>Status:</strong> 100% Terverifikasi Spasial
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ----------------------------------------------------
// SCENE 3: SLA PIPELINE & DISPOSISI
// ----------------------------------------------------
const SceneSlaWorkflow: React.FC<{ frame: number; fps: number }> = ({ frame, fps }) => {
  const enterSpring = spring({ frame, fps, config: { damping: 14 } });
  const opacity = interpolate(frame, [0, 20, 95, 110], [0, 1, 1, 0]);

  const steps = [
    { num: '01', title: 'Laporan Masuk', desc: 'Foto Bukti + GPS' },
    { num: '02', title: 'Verifikasi Sarpras', desc: 'Validasi & Urgensi' },
    { num: '03', title: 'Disposisi SPK', desc: 'Notifikasi WhatsApp' },
    { num: '04', title: 'Penanganan Teknisi', desc: 'Sesuai Batas SLA' },
    { num: '05', title: 'Tiket Selesai', desc: 'QR Code & Berita Acara' },
  ];

  return (
    <AbsoluteFill
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 80px',
        opacity,
      }}
    >
      <div
        style={{
          transform: `translateY(${(1 - enterSpring) * 60}px)`,
          textAlign: 'center',
          maxWidth: 1260,
          width: '100%',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            padding: '5px 16px',
            borderRadius: 20,
            background: 'rgba(197, 146, 53, 0.2)',
            border: '1px solid #c59235',
            color: '#f6d27e',
            fontSize: 13,
            fontWeight: 800,
            letterSpacing: 1.5,
            marginBottom: 12,
          }}
        >
          FITUR UNGGULAN 2
        </div>

        <h2 style={{ fontSize: 52, fontWeight: 900, margin: '0 0 12px 0', color: '#ffffff' }}>
          SLA Terstandarisasi &amp; Disposisi Otomatis
        </h2>
        <p style={{ fontSize: 20, color: '#94a3b8', margin: '0 0 46px 0' }}>
          Alur 5 tahapan transparan dari pelaporan hingga penerbitan tiket PDF ber-QR Code
        </p>

        {/* Stepper Pipeline */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            gap: 18,
            position: 'relative',
          }}
        >
          {steps.map((st, i) => {
            const stepSpring = spring({
              frame: frame - i * 8,
              fps,
              config: { damping: 12 },
            });
            return (
              <div
                key={st.num}
                style={{
                  transform: `translateY(${(1 - Math.max(0, stepSpring)) * 40}px)`,
                  background: 'linear-gradient(135deg, rgba(9, 28, 20, 0.8) 0%, rgba(0, 90, 54, 0.2) 100%)',
                  border: '1.5px solid rgba(197, 146, 53, 0.4)',
                  borderRadius: 16,
                  padding: '28px 18px',
                  boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
                  textAlign: 'left',
                }}
              >
                <div
                  style={{
                    fontSize: 22,
                    fontWeight: 900,
                    color: '#c59235',
                    marginBottom: 14,
                  }}
                >
                  {st.num}
                </div>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#ffffff', marginBottom: 6 }}>
                  {st.title}
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.4 }}>{st.desc}</div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ----------------------------------------------------
// SCENE 4: CLOSING IMPACT & CTA
// ----------------------------------------------------
const SceneClosing: React.FC<{ frame: number; fps: number }> = ({ frame, fps }) => {
  const enterSpring = spring({ frame, fps, config: { damping: 12 } });

  const kpis = [
    { value: '100%', label: 'Validasi Spasial GIS' },
    { value: '5 Kawasan', label: 'Terintegrasi Penuh' },
    { value: '2-24 Jam', label: 'Standarisasi SLA' },
  ];

  return (
    <AbsoluteFill
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 80px',
      }}
    >
      <div
        style={{
          transform: `scale(${enterSpring})`,
          textAlign: 'center',
          maxWidth: 1100,
        }}
      >
        <h2
          style={{
            fontSize: 58,
            fontWeight: 900,
            margin: '0 0 16px 0',
            background: 'linear-gradient(135deg, #ffffff 40%, #f6d27e 80%, #c59235 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
          }}
        >
          Transformasi Tata Kelola Sarpras Kampus Siber
        </h2>

        <p style={{ fontSize: 22, color: '#cbd5e1', margin: '0 0 40px 0' }}>
          Efisiensi pelaporan civitas, akuntabilitas teknisi, dan kepatuhan SLA yang terukur
        </p>

        {/* 3 Metric Box */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 24,
            marginBottom: 44,
          }}
        >
          {kpis.map((k) => (
            <div
              key={k.label}
              style={{
                background: 'rgba(0, 90, 54, 0.3)',
                border: '1.5px solid #c59235',
                borderRadius: 18,
                padding: '24px 20px',
                boxShadow: '0 10px 40px rgba(0,0,0,0.4)',
              }}
            >
              <div style={{ fontSize: 44, fontWeight: 900, color: '#f6d27e', marginBottom: 6 }}>
                {k.value}
              </div>
              <div style={{ fontSize: 14, color: '#cbd5e1', fontWeight: 600 }}>{k.label}</div>
            </div>
          ))}
        </div>

        {/* Domain Badge */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 32px',
            borderRadius: 30,
            background: 'linear-gradient(135deg, #005a36 0%, #064e3b 100%)',
            border: '2px solid #c59235',
            boxShadow: '0 0 35px rgba(197, 146, 53, 0.4)',
          }}
        >
          <span style={{ fontSize: 20 }}>🌐</span>
          <span style={{ fontSize: 20, fontWeight: 800, color: '#ffffff', letterSpacing: 0.5 }}>
            http://simpel.103.140.22.112.nip.io
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
