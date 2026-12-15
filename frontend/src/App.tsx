import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "./contexts/AuthContext";
import { ModalProvider } from "./components/ModalContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { Header } from "./components/Header";
import { ServerStatus } from "./components/ServerStatus";
import { usePageTracking } from "./hooks/usePageTracking";
import { useEffect } from "react";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import SignUp from "./pages/SignUp";
import ResetPassword from "./pages/ResetPassword";
import CompleteAccountSetup from "./pages/CompleteAccountSetup";
import Home from "./pages/Home";
import Rounds from "./pages/Rounds";
import RoundDetail from "./pages/RoundDetail";
import SharedRoundDetail from "./pages/SharedRoundDetail";
import NewRound from "./pages/NewRound";
import EditRound from "./pages/EditRound";
import Shots from "./pages/Shots";
import HoleSetup from "./pages/HoleSetup";
import Stats from "./pages/Stats";
import Handicap from "./pages/Handicap";
import Journals from "./pages/Journals";
import JournalEdit from "./pages/JournalEdit";
import Courses from "./pages/Courses";
import AdminHome from "./pages/AdminHome";
import AdminImport from "./pages/AdminImport";
import AdminUsers from "./pages/AdminUsers";
import AdminUserDetail from "./pages/AdminUserDetail";
import Training from "./pages/Training";
import TrainingHistory from "./pages/TrainingHistory";
import TrainingStats from "./pages/TrainingStats";
import Groups from "./pages/Groups";
import GroupJoin from "./pages/GroupJoin";
import GroupMyPage from "./pages/GroupMyPage";
import GroupRankings from "./pages/GroupRankings";
import GroupComparison from "./pages/GroupComparison";
import GroupMembers from "./pages/GroupMembers";
import GroupRounds from "./pages/GroupRounds";
import GroupDateRounds from "./pages/GroupDateRounds";
import GroupMemberHistory from "./pages/GroupMemberHistory";
import GroupActivity from "./pages/GroupActivity";
import GroupScoreTaking from "./pages/GroupScoreTaking";
import MemberCalendar from "./pages/MemberCalendar";
import MemberProfile from "./pages/MemberProfile";
import MemberHandicap from "./pages/MemberHandicap";
import AccountSecurity from "./pages/AccountSecurity";
import Feedback from "./pages/Feedback";

function AppRoutes() {
  // ページ遷移を自動追跡
  usePageTracking();

  const location = useLocation();
  const isLandingPage = location.pathname === '/' || location.pathname === '/landing.html';

  // サービスワーカーの無効化（既存のものを削除）
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const registration of registrations) {
          registration.unregister();
          console.log('[ServiceWorker] Unregistered existing service worker');
        }
      });
    }
  }, []);

  return (
    <>
      <ServerStatus />
      <div className="layout-shell">
        {!isLandingPage && <Header />}
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3000,
            style: {
              background: '#fff',
              color: '#0b1f33',
              padding: '16px',
              borderRadius: '8px',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
            },
            success: {
              iconTheme: {
                primary: '#10b981',
                secondary: '#fff',
              },
            },
            error: {
              iconTheme: {
                primary: '#ef4444',
                secondary: '#fff',
              },
            },
          }}
        />
        <main>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/index.html" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            {/* 公開共有リンク（認証不要） */}
            <Route path="/public/rounds/share/:token" element={<SharedRoundDetail />} />
            <Route
              path="/complete-account-setup"
              element={
                <ProtectedRoute>
                  <CompleteAccountSetup />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app"
              element={
                <ProtectedRoute>
                  <Home />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rounds"
              element={
                <ProtectedRoute>
                  <Rounds />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rounds/:roundId"
              element={
                <ProtectedRoute allowUnauthorized>
                  <RoundDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rounds/new"
              element={
                <ProtectedRoute>
                  <NewRound />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rounds/:roundId/edit"
              element={
                <ProtectedRoute>
                  <EditRound />
                </ProtectedRoute>
              }
            />
            <Route
              path="/stats"
              element={
                <ProtectedRoute>
                  <Stats />
                </ProtectedRoute>
              }
            />
            <Route
              path="/handicap"
              element={
                <ProtectedRoute>
                  <Handicap />
                </ProtectedRoute>
              }
            />
            <Route
              path="/journals"
              element={
                <ProtectedRoute>
                  <Journals />
                </ProtectedRoute>
              }
            />
            <Route
              path="/journals/new"
              element={
                <ProtectedRoute>
                  <JournalEdit />
                </ProtectedRoute>
              }
            />
            <Route
              path="/journals/:id/edit"
              element={
                <ProtectedRoute>
                  <JournalEdit />
                </ProtectedRoute>
              }
            />
            <Route
              path="/courses"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <Courses />
                </ProtectedRoute>
              }
            />
            <Route
              path="/training"
              element={
                <ProtectedRoute>
                  <Training />
                </ProtectedRoute>
              }
            />
            <Route
              path="/training/history"
              element={
                <ProtectedRoute>
                  <TrainingHistory />
                </ProtectedRoute>
              }
            />
            <Route
              path="/training/stats"
              element={
                <ProtectedRoute>
                  <TrainingStats />
                </ProtectedRoute>
              }
            />
            <Route
              path="/account/security"
              element={
                <ProtectedRoute>
                  <AccountSecurity />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups"
              element={
                <ProtectedRoute>
                  <Groups />
                </ProtectedRoute>
              }
            />
            {/* グループ招待リンク */}
            <Route
              path="/groups/join/:token"
              element={
                <ProtectedRoute>
                  <GroupJoin />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId"
              element={
                <ProtectedRoute>
                  <GroupMyPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/rankings"
              element={
                <ProtectedRoute>
                  <GroupRankings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/comparison"
              element={
                <ProtectedRoute>
                  <GroupComparison />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/members"
              element={
                <ProtectedRoute>
                  <GroupMembers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/members/:userId"
              element={
                <ProtectedRoute>
                  <MemberProfile />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/activity"
              element={
                <ProtectedRoute>
                  <GroupActivity />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/members/:userId/calendar"
              element={
                <ProtectedRoute>
                  <MemberCalendar />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/rounds"
              element={
                <ProtectedRoute>
                  <GroupRounds />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/rounds-by-date"
              element={
                <ProtectedRoute>
                  <GroupDateRounds />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/score-taking"
              element={
                <ProtectedRoute>
                  <GroupScoreTaking />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/members/:userId/history"
              element={
                <ProtectedRoute>
                  <GroupMemberHistory />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId/members/:userId/handicap"
              element={
                <ProtectedRoute>
                  <MemberHandicap />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rounds/:roundId/setup"
              element={
                <ProtectedRoute>
                  <HoleSetup />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rounds/:roundId/shots"
              element={
                <ProtectedRoute>
                  <Shots />
                </ProtectedRoute>
              }
            />
            <Route
              path="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <AdminHome />
                </ProtectedRoute>
              }
            />
            <Route
              path="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/import"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <AdminImport />
                </ProtectedRoute>
              }
            />
            <Route
              path="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <AdminUsers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users/:userId"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <AdminUserDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/feedback"
              element={
                <ProtectedRoute>
                  <Feedback />
                </ProtectedRoute>
              }
            />
          </Routes>
        </main>
      </div>
    </>
  );
}

import { Helmet } from "react-helmet-async";

function App() {
  return (
    <AuthProvider>
      <ModalProvider>
        <Helmet>
          <title>Strokes Gained Tracker</title>
        </Helmet>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </ModalProvider>
    </AuthProvider>
  );
}

export default App;
