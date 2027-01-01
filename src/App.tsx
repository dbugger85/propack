import type { ReactNode } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router'
import { ConfirmProvider } from './components/Confirm'
import { ErrorBoundary } from './components/ErrorBoundary'
import { RequireFamily } from './components/Guards'
import { Notice, Page } from './components/ui'
import { AuthProvider } from './lib/auth'
import { SyncProvider } from './sync/SyncProvider'
import EditTripPage from './pages/EditTripPage'
import FamilyPage from './pages/FamilyPage'
import FriendPage from './pages/FriendPage'
import HomePage from './pages/HomePage'
import ImportPage from './pages/ImportPage'
import JoinPage from './pages/JoinPage'
import KindPage from './pages/KindPage'
import KindsPage from './pages/KindsPage'
import LoginPage from './pages/LoginPage'
import NewTripPage from './pages/NewTripPage'
import ReviewPage from './pages/ReviewPage'
import SettingsPage from './pages/SettingsPage'
import TripPage from './pages/TripPage'
import WelcomePage from './pages/WelcomePage'

// No lazy() pages on purpose: the offline copy (phase 3) then holds the whole app
const family = (page: ReactNode) => <RequireFamily>{page}</RequireFamily>

export default function App() {
  return (
    <AuthProvider>
      <SyncProvider>
        <ConfirmProvider>
          <BrowserRouter>
            <ErrorBoundary>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/join/:code" element={<JoinPage />} />
                <Route path="/friend/:code" element={<FriendPage />} />
                <Route path="/welcome" element={<WelcomePage />} />
                <Route path="/" element={family(<HomePage />)} />
                <Route path="/new" element={family(<NewTripPage />)} />
                <Route path="/trip/:id" element={family(<TripPage />)} />
                <Route path="/trip/:id/edit" element={family(<EditTripPage />)} />
                <Route path="/trip/:id/review" element={family(<ReviewPage />)} />
                <Route path="/import" element={family(<ImportPage />)} />
                <Route path="/kinds" element={family(<KindsPage />)} />
                <Route path="/kinds/:id" element={family(<KindPage />)} />
                <Route path="/family" element={family(<FamilyPage />)} />
                <Route path="/settings" element={family(<SettingsPage />)} />
                <Route path="*" element={<Page><Notice>This page does not exist</Notice><Link to="/" className="text-brand underline">Go to your trips</Link></Page>} />
              </Routes>
            </ErrorBoundary>
          </BrowserRouter>
        </ConfirmProvider>
      </SyncProvider>
    </AuthProvider>
  )
}
