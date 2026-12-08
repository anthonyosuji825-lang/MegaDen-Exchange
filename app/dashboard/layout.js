import AnnouncementGate from '@/components/AnnouncementGate'

export default function DashboardLayout({ children }) {
  return (
    <>
      {children}
      <AnnouncementGate />
    </>
  )
}