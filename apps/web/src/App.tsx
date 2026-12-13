import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { initOfficialGameData } from '@dvht/shared-engine';
import { DeckBuilderPage } from './pages/DeckBuilderPage';
import { DuelArenaPage } from './pages/DuelArenaPage';
import { HomePage } from './pages/HomePage';
import { RoomLobbyPage } from './pages/RoomLobbyPage';
import { RoomsPage } from './pages/RoomsPage';
import { useAuthStore } from './stores/authStore';

initOfficialGameData();

export function App() {
  useEffect(() => {
    void useAuthStore.getState().initAuth();
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/deck-builder" element={<DeckBuilderPage />} />
        <Route path="/rooms" element={<RoomsPage />} />
        <Route path="/room" element={<Navigate to="/rooms" replace />} />
        <Route path="/room/:code" element={<RoomLobbyPage />} />
        <Route path="/solo" element={<DuelArenaPage soloMode />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
