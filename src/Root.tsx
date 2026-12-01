import React from 'react';
import { Composition } from 'remotion';
import { SimpelDemo } from './SimpelDemo';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="SimpelDemo"
        component={SimpelDemo}
        durationInFrames={450} // 15 Detik pada 30 fps
        fps={30}
        width={1920}
        height={1080}
      />
    </>
  );
};
