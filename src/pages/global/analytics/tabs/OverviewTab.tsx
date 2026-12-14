import { StatSection } from '../../components/StatSection'
import { WeeklySection } from '../../components/WeeklySection'

export default function OverviewTab() {
  return (
    <StatSection title="Týdenní přehled" id="weekly" defaultOpen>
      <WeeklySection />
    </StatSection>
  )
}
