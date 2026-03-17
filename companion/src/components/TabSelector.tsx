export function TabSelector({ tabs, active, onSelect }: { tabs: string[]; active: string; onSelect: (tab: string) => void }) {
  return (
    <div className="tab-selector">
      {tabs.map((tab) => (
        <button key={tab} className={active === tab ? 'active' : ''} onClick={() => onSelect(tab)}>
          {tab}
        </button>
      ))}
    </div>
  );
}
