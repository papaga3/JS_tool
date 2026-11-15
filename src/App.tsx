import AppShell from './components/AppShell'
import PlayerProvider from './game/PlayerProvider'
import AdventureProvider from './game/AdventureProvider'
import NpcProvider from './game/NpcProvider'
import WorldProvider from './game/WorldProvider'
import HeroActionsProvider from './game/HeroActionsProvider'
import GameSessionProvider from './game/GameSessionProvider'
import ItemInfoProvider from './components/itemInfo/ItemInfoProvider'

function App() {
  return (
    <PlayerProvider>
      <AdventureProvider>
        <NpcProvider>
          <WorldProvider>
            <GameSessionProvider>
              <HeroActionsProvider>
                <ItemInfoProvider>
                  <AppShell />
                </ItemInfoProvider>
              </HeroActionsProvider>
            </GameSessionProvider>
          </WorldProvider>
        </NpcProvider>
      </AdventureProvider>
    </PlayerProvider>
  )
}

export default App
