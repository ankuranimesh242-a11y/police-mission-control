import { Search } from 'lucide-react';

export function SearchBar({ value, onChange, placeholder = 'Search..' }: { value: string; onChange: (next: string) => void; placeholder?: string }) {
  return (
    <label className="search-bar">
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      <Search size={26} />
    </label>
  );
}
