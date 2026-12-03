import { Navigate, Route, Routes } from 'react-router-dom'
import { Home } from './pages/Home'
import { ProfilePicker } from './pages/ProfilePicker'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ProfilePicker />} />
      <Route path="/home" element={<Home />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
