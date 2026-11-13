import AppShell from './components/AppShell'
import PlayerProvider from './game/PlayerProvider'
import AdventureProvider from './game/AdventureProvider'
import NpcProvider from './game/NpcProvider'
import ItemInfoProvider from './components/itemInfo/ItemInfoProvider'

function App() {
  return (
    <PlayerProvider>
      <AdventureProvider>
        <NpcProvider>
          <ItemInfoProvider>
            <AppShell />
          </ItemInfoProvider>
        </NpcProvider>
      </AdventureProvider>
    </PlayerProvider>
  )
}

export default App
