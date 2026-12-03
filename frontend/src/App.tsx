import { Navigate, Route, Routes } from 'react-router-dom'
import { Home } from './pages/Home'
import { ProfilePicker } from './pages/ProfilePicker'
import { CharacterPage } from './pages/CharacterPage'
import { DmArt } from './pages/DmArt'
import { WizardPage } from './pages/wizard/WizardPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ProfilePicker />} />
      <Route path="/home" element={<Home />} />
      <Route path="/personajes/nuevo" element={<WizardPage />} />
      <Route path="/personajes/:id" element={<CharacterPage />} />
      <Route path="/personajes/:id/editar" element={<WizardPage />} />
      <Route path="/dm/ilustraciones" element={<DmArt />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
