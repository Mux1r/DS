import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'motion/react';
import App from './App.tsx';
import {pressFeedback} from './motion';
import {waitForPendingWrites} from 'firebase/firestore';
import {setupAutoUpdate} from './appUpdate';
import {db} from './firebase';
import './index.css';

setupAutoUpdate(() => waitForPendingWrites(db));
pressFeedback();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);
