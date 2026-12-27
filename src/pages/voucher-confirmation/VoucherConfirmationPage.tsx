// «Vouchery»: tištěné k vyřízení, prodej v salonu, platby kartou z webu (vedení).
// s363: ruční formulář „Potvrzení voucheru“ zrušen — e-maily odcházejí samy; znovu poslat PDF
// jde u konkrétní platby (CardPaymentsCard → „Poslat e-mail znovu“).
import { useAppContext } from '../../context/useAppContext'
import { kickerCls, pageShellCls } from '../../ui/kit'
import { CardPaymentsCard } from './CardPaymentsCard'
import { PaperQueueCard } from './PaperQueueCard'
import { SalonSaleCard } from './SalonSaleCard'

const VoucherConfirmationPage = () => {
  // s328: administrátorka tu jen prodává v salonu; platby kartou — vedení
  const { userRole } = useAppContext()
  const isManagement = userRole === 'owner' || userRole === 'manager'

  return (
    <div className={pageShellCls}>
      <div className={kickerCls}>Barbitch Admin</div>
      <h1 className="m-0 mb-[18px] text-[24px] leading-[1.2] font-extrabold text-ink">Vouchery</h1>
      <PaperQueueCard />
      <SalonSaleCard />
      {isManagement && <CardPaymentsCard />}
    </div>
  )
}

export default VoucherConfirmationPage
