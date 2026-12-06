import React, { useState } from 'react';
import { AuthProvider, useAuth } from './store/AuthContext';
import { Layout, type NavKey } from './components/Layout';
import { ChatDrawer } from './components/ChatDrawer';
import { CampusAssistant } from './components/CampusAssistant';
import { LoginView } from './features/auth/LoginView';
import { DashboardView } from './features/dashboard/DashboardView';
import { AcademicView } from './features/academic/AcademicView';
import { BookingView } from './features/booking/BookingView';
import { LifeView } from './features/life/LifeView';
import { MapView } from './features/map/MapView';
import { CommunityView } from './features/community/CommunityView';
import { MarketView } from './features/market/MarketView';
import { ClubsView } from './features/clubs/ClubsView';

const AppShell: React.FC = () => {
  const { user, loading } = useAuth();
  const [active, setActive] = useState<NavKey>('dashboard');
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPeer, setChatPeer] = useState<{ id: string; name: string; contextType?: string; contextId?: string } | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--text-muted)]">
        正在连接 HustLife · 华中大校脉...
      </div>
    );
  }

  if (!user) {
    return <><LoginView /><CampusAssistant page="登录" /></>;
  }

  return (
    <>
      <Layout
        active={active}
        onNavigate={setActive}
        onOpenChat={() => {
          setChatPeer(null);
          setChatOpen(true);
        }}
      >
        {active === 'dashboard' && <DashboardView onNavigate={setActive} />}
        {active === 'academic' && <AcademicView />}
        {active === 'booking' && <BookingView />}
        {active === 'life' && <LifeView />}
        {active === 'map' && <MapView />}
        {active === 'community' && <CommunityView />}
        {active === 'market' && (
          <MarketView
            onStartChat={(peer) => {
              setChatPeer(peer);
              setChatOpen(true);
            }}
          />
        )}
        {active === 'clubs' && <ClubsView />}
      </Layout>

      <ChatDrawer open={chatOpen} initialPeer={chatPeer} onClose={() => setChatOpen(false)} />
      <CampusAssistant key={user.id} page={({ dashboard: '今日', academic: '学业', booking: '自习', life: '生活', map: '地图', community: '树洞', market: '集市', clubs: '社团' })[active]} />
    </>
  );
};

export const App: React.FC = () => (
  <AuthProvider>
    <AppShell />
  </AuthProvider>
);

export default App;
