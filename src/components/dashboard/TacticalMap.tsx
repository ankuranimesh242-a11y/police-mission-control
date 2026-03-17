import { Building2, CarFront, Map, Maximize2, Minus, Plus, Settings2, UserRound, X } from 'lucide-react';
import { divIcon } from 'leaflet';
import type { LeafletEventHandlerFnMap, Map as LeafletMap, Marker as LeafletMarker } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchMapConfig, saveMapConfig } from '@/lib/mapConfigClient';
import { defaultMapScenarioConfig, type MapScenarioConfig, type ScenarioEntity, type ScenarioMapKind, type ScenarioPoint } from '@/types/mapConfig';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Input } from '@/components/ui/input';

interface TacticalMapProps {
  officers: { id: string }[];
  activeOfficerIds?: Set<string>;
  isActive: boolean;
  transmitting: boolean;
  activeChannel: string | null;
  preferredMode?: ScenarioMapKind;
  onModeChange?: (mode: ScenarioMapKind) => void;
  onRequestExpand?: () => void;
}

const CITY_ZOOM_MIN = 13;
const CITY_ZOOM_MAX = 17;
const CITY_ZOOM_INITIAL = 15;
const COLORS = ['#58A6FF', '#F97316', '#22C55E', '#EAB308', '#EC4899', '#A855F7', '#06B6D4', '#EF4444'];
const MOVEMENT_SPEED_SCALE = 0.33;
const SPEED_SLIDER_MIN = 0.1;
const SPEED_SLIDER_MAX = 5;
const SPEED_SLIDER_STEP = 0.1;

type PendingAction =
  | { map: ScenarioMapKind; entityId: string; field: 'position' }
  | { map: ScenarioMapKind; entityId: string; field: 'movement'; step: 1 | 2 }
  | null;

function markerIcon({ color, isActive, variant }: { color: string; isActive: boolean; variant: 'car' | 'officer' }) {
  const html = renderToStaticMarkup(
    <div className='relative inline-flex items-center justify-center'><PoliceUnitIcon color={color} isActive={isActive} variant={variant} /></div>,
  );
  return divIcon({ html, className: 'leaflet-police-unit-icon', iconSize: [20, 20], iconAnchor: [10, 10] });
}

function PoliceUnitIcon({ color, isActive, variant }: { color: string; isActive: boolean; variant: 'car' | 'officer' }) {
  return <><span className='relative inline-flex h-5 w-5 items-center justify-center rounded-md border border-slate-950 bg-[#0f172a]/90 text-white shadow-sm'>{isActive && <span className='absolute inset-0 rounded-md border border-destructive/70 animate-ping' />}{variant === 'officer' ? <UserRound className='h-3.5 w-3.5' style={{ color }} strokeWidth={1.8} /> : <CarFront className='h-3.5 w-3.5' style={{ color }} strokeWidth={1.8} />}</span></>;
}

function nextColor(entities: ScenarioEntity[]) {
  const used = new Set(entities.map((e) => e.color.toLowerCase()));
  return COLORS.find((c) => !used.has(c.toLowerCase())) ?? COLORS[entities.length % COLORS.length];
}

function makeEntity(map: ScenarioMapKind, type: 'officer' | 'car', entities: ScenarioEntity[]): ScenarioEntity {
  const suffix = entities.length + 1;
  const id = `${type}-${Date.now()}-${suffix}`;
  return {
    id,
    type,
    label: `${type === 'officer' ? 'P' : 'Car'} ${suffix}`,
    color: nextColor(entities),
    position: map === 'apartment' ? { kind: 'apartment', xPct: 50, yPct: 50 } : { kind: 'city', lat: 59.3183, lng: 18.0706 },
    route: { enabled: false, a: null, b: null },
    movement: { enabled: false, speed: 1, direction: 'toB' },
  };
}

const normalizeMapScenarioConfig = (config: MapScenarioConfig): MapScenarioConfig => {
  const normalizeEntities = (entities: ScenarioEntity[]) => entities.map((entity) => ({
    ...entity,
    movement: { ...entity.movement, direction: entity.movement.direction ?? 'toB' },
  }));

  return {
    ...config,
    maps: {
      apartment: { entities: normalizeEntities(config.maps.apartment.entities) },
      city: { entities: normalizeEntities(config.maps.city.entities) },
    },
  };
};

const draftDiffKey = (config: MapScenarioConfig) => JSON.stringify({ version: config.version, maps: config.maps });

export function TacticalMap({ activeOfficerIds, isActive, transmitting, activeChannel, preferredMode = 'apartment', onModeChange, onRequestExpand }: TacticalMapProps) {
  const [mode, setMode] = useState<ScenarioMapKind>(preferredMode);
  const [mapConfig, setMapConfig] = useState<MapScenarioConfig>(defaultMapScenarioConfig());
  const [savedSnapshot, setSavedSnapshot] = useState<MapScenarioConfig>(defaultMapScenarioConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'error'>('idle');
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [pickCompletionMessage, setPickCompletionMessage] = useState<string | null>(null);
  const [cityMap, setCityMap] = useState<LeafletMap | null>(null);
  const [apartmentZoom, setApartmentZoom] = useState(1);
  const [apartmentPan, setApartmentPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const apartmentViewportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => setMode(preferredMode), [preferredMode]);

  useEffect(() => {
    void fetchMapConfig().then((loaded) => {
      const normalized = normalizeMapScenarioConfig(loaded);
      setMapConfig(normalized);
      setSavedSnapshot(normalized);
    });
  }, []);

  useEffect(() => {
    const onEsc = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setPendingAction(null);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  useEffect(() => {
    if (pendingAction && settingsOpen) {
      setSettingsOpen(false);
    }
  }, [pendingAction, settingsOpen]);

  useEffect(() => {
    if (!isActive) return;
    const timer = window.setInterval(() => {
      setMapConfig((prev) => {
        const tickMap = (entities: ScenarioEntity[]) => entities.map((entity) => {
          if (!entity.movement.enabled || !entity.route.enabled || !entity.route.a || !entity.route.b) return entity;
          const current = entity.position;
          const direction = entity.movement.direction ?? 'toB';

          if (current.kind === 'apartment') {
            const routeA = entity.route.a;
            const routeB = entity.route.b;
            if (!routeA || !routeB || routeA.kind !== 'apartment' || routeB.kind !== 'apartment') return entity;

            const target = direction === 'toB' ? routeB : routeA;
            const nextDirection = direction === 'toB' ? 'toA' : 'toB';
            const dx = target.xPct - current.xPct;
            const dy = target.yPct - current.yPct;
            const d = Math.hypot(dx, dy);
            const step = Math.max(0.1 * MOVEMENT_SPEED_SCALE, entity.movement.speed * 0.5 * MOVEMENT_SPEED_SCALE);

            if (d <= step) {
              return { ...entity, position: { kind: 'apartment', xPct: target.xPct, yPct: target.yPct }, movement: { ...entity.movement, direction: nextDirection } };
            }

            const ratio = step / d;
            return {
              ...entity,
              position: { kind: 'apartment', xPct: current.xPct + dx * ratio, yPct: current.yPct + dy * ratio },
              movement: { ...entity.movement, direction },
            };
          }

          const routeA = entity.route.a;
          const routeB = entity.route.b;
          if (!routeA || !routeB || routeA.kind !== 'city' || routeB.kind !== 'city') return entity;

          const target = direction === 'toB' ? routeB : routeA;
          const nextDirection = direction === 'toB' ? 'toA' : 'toB';
          const dLat = target.lat - current.lat;
          const dLng = target.lng - current.lng;
          const d = Math.hypot(dLat, dLng);
          const step = Math.max(0.00002 * MOVEMENT_SPEED_SCALE, entity.movement.speed * 0.00003 * MOVEMENT_SPEED_SCALE);

          if (d <= step) {
            return { ...entity, position: { kind: 'city', lat: target.lat, lng: target.lng }, movement: { ...entity.movement, direction: nextDirection } };
          }

          const ratio = step / d;
          return {
            ...entity,
            position: { kind: 'city', lat: current.lat + dLat * ratio, lng: current.lng + dLng * ratio },
            movement: { ...entity.movement, direction },
          };
        });

        return { ...prev, maps: { apartment: { entities: tickMap(prev.maps.apartment.entities) }, city: { entities: tickMap(prev.maps.city.entities) } } };
      });
    }, 120);
    return () => window.clearInterval(timer);
  }, [isActive]);

  const entities = mapConfig.maps[mode].entities;
  const visibleEntities = useMemo(() => entities, [entities]);
  const hasUnsavedChanges = draftDiffKey(mapConfig) !== draftDiffKey(savedSnapshot);

  const patchEntity = (mapKind: ScenarioMapKind, id: string, patch: Partial<ScenarioEntity>) => {
    setMapConfig((prev) => ({ ...prev, maps: { ...prev.maps, [mapKind]: { entities: prev.maps[mapKind].entities.map((e) => e.id === id ? { ...e, ...patch } : e) } } }));
  };

  const applyPoint = (mapKind: ScenarioMapKind, point: ScenarioPoint) => {
    if (!pendingAction || pendingAction.map !== mapKind) return;

    if (pendingAction.field === 'position') {
      setMapConfig((prev) => ({
        ...prev,
        maps: {
          ...prev.maps,
          [mapKind]: {
            entities: prev.maps[mapKind].entities.map((e) => (e.id === pendingAction.entityId ? { ...e, position: point } : e)),
          },
        },
      }));
      setPendingAction(null);
      return;
    }

    if (pendingAction.field === 'movement' && pendingAction.step === 1) {
      setMapConfig((prev) => ({
        ...prev,
        maps: {
          ...prev.maps,
          [mapKind]: {
            entities: prev.maps[mapKind].entities.map((e) => (e.id === pendingAction.entityId ? { ...e, route: { ...e.route, a: point } } : e)),
          },
        },
      }));
      setPendingAction({ ...pendingAction, step: 2 });
      return;
    }

    setMapConfig((prev) => ({
      ...prev,
      maps: {
        ...prev.maps,
        [mapKind]: {
          entities: prev.maps[mapKind].entities.map((e) => {
            if (e.id !== pendingAction.entityId) return e;
            const routeA = e.route.a;
            const routeB = point;
            return {
              ...e,
              position: routeA ?? e.position,
              route: { ...e.route, enabled: true, a: routeA, b: routeB },
              movement: { ...e.movement, enabled: true, direction: 'toB' },
            };
          }),
        },
      },
    }));
    setPendingAction(null);
    setPickCompletionMessage('Movement route set (2/2). Movement enabled.');
    window.setTimeout(() => setPickCompletionMessage(null), 1600);
  };

  const saveDraft = async () => {
    setSaving('saving');
    setSaveErrorMessage(null);
    try {
      const next = await saveMapConfig(mapConfig);
      setMapConfig(next);
      setSavedSnapshot(next);
      setSaving('idle');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown map config save error';
      console.error('Failed to save map config', error);
      setSaveErrorMessage(message);
      setSaving('error');
    }
  };

  const cancelDraftChanges = () => {
    setMapConfig(savedSnapshot);
    setPendingAction(null);
    setSettingsOpen(false);
    setSaving('idle');
    setSaveErrorMessage(null);
  };

  const pendingEntity = pendingAction
    ? mapConfig.maps[pendingAction.map].entities.find((entity) => entity.id === pendingAction.entityId) ?? null
    : null;
  const pendingFieldLabel = pendingAction?.field === 'position'
    ? 'Position'
    : pendingAction?.field === 'movement'
      ? pendingAction.step === 1
        ? 'Movement Start (1/2)'
        : 'Movement End (2/2)'
      : null;

  if (!isActive) return <div className='tactical-panel h-full flex items-center justify-center'><span className='text-muted-foreground text-sm'>Start an incident to activate tactical map</span></div>;

  return <div className='tactical-panel h-full flex flex-col overflow-hidden relative'>
    <div className='px-3 py-2 border-b border-border flex items-center justify-between gap-2'>
      <div><span className='text-xs font-semibold tracking-wider text-muted-foreground'>TACTICAL MAP</span><div className='text-[10px] text-muted-foreground font-mono'>{mode === 'apartment' ? 'Hornsgatan 42 — Apartment 3B' : 'Stockholm city scenario'} · {saving === 'saving' ? 'Saving…' : saving === 'error' ? 'Save failed' : `Last saved ${new Date(savedSnapshot.updatedAt).toLocaleTimeString()}`} · {hasUnsavedChanges ? 'Unsaved changes' : 'All changes saved'}</div></div>
      <div className='flex items-center gap-1'>
        <button onClick={() => mode === 'apartment' ? setApartmentZoom((v) => Math.max(0.7, v - 0.15)) : cityMap?.setZoom(Math.max(CITY_ZOOM_MIN, cityMap.getZoom() - 1))} className='p-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent'><Minus className='w-3 h-3' /></button>
        <button onClick={() => mode === 'apartment' ? setApartmentZoom((v) => Math.min(2.2, v + 0.15)) : cityMap?.setZoom(Math.min(CITY_ZOOM_MAX, cityMap.getZoom() + 1))} className='p-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent'><Plus className='w-3 h-3' /></button>
        <button onClick={() => { const next = mode === 'apartment' ? 'city' : 'apartment'; setMode(next); onModeChange?.(next); }} className='inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent'>{mode === 'apartment' ? <><Map className='h-3 w-3' />City view</> : <><Building2 className='h-3 w-3' />Apartment view</>}</button>
        <button onClick={() => setSettingsOpen((open) => !open)} className='p-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent'><Settings2 className='w-3 h-3' /></button>
        {onRequestExpand && <button onClick={onRequestExpand} className='p-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent' title='Expand map'><Maximize2 className='w-3 h-3' /></button>}
      </div>
    </div>

    {pendingAction && pendingEntity && (
      <div className='px-3 py-2 border-b border-primary/40 bg-primary/10 text-xs flex items-center justify-between gap-2'>
        <span>
          Pick mode: {pendingAction.field === 'movement'
            ? `Movement ${pendingAction.step}/2 — click map to set ${pendingAction.step === 1 ? 'Start' : 'End'} for ${pendingEntity.label} (${pendingAction.map}). Press Esc to cancel.`
            : `click map to set ${pendingFieldLabel} for ${pendingEntity.label} (${pendingAction.map}). Press Esc to cancel.`}
        </span>
        <button className='px-2 py-1 rounded border border-border hover:bg-accent' onClick={() => setPendingAction(null)}>Cancel pick</button>
      </div>
    )}

    {pickCompletionMessage && (
      <div className='px-3 py-2 border-b border-emerald-500/40 bg-emerald-500/10 text-xs'>
        {pickCompletionMessage}
      </div>
    )}

    {mode === 'apartment' ? <div ref={apartmentViewportRef} className={`flex-1 relative bg-[#0b1422] overflow-hidden ${pendingAction?.map === 'apartment' ? 'cursor-crosshair' : ''}`} onPointerDown={(event) => { dragRef.current = { x: event.clientX, y: event.clientY, panX: apartmentPan.x, panY: apartmentPan.y }; }} onPointerMove={(event) => { if (!dragRef.current) return; const dx = event.clientX - dragRef.current.x; const dy = event.clientY - dragRef.current.y; setApartmentPan({ x: dragRef.current.panX + dx, y: dragRef.current.panY + dy }); }} onPointerUp={() => { dragRef.current = null; }} onClick={(event) => {
      if (!pendingAction || pendingAction.map !== 'apartment') return;
      const rect = event.currentTarget.getBoundingClientRect();
      const xPct = ((event.clientX - rect.left - apartmentPan.x) / (rect.width * apartmentZoom)) * 100;
      const yPct = ((event.clientY - rect.top - apartmentPan.y) / (rect.height * apartmentZoom)) * 100;
      applyPoint('apartment', { kind: 'apartment', xPct: Math.max(0, Math.min(100, xPct)), yPct: Math.max(0, Math.min(100, yPct)) });
    }}>
      <div className='absolute inset-0' style={{ transform: `translate(${apartmentPan.x}px, ${apartmentPan.y}px) scale(${apartmentZoom})`, transformOrigin: '50% 50%' }}>
        <ApartmentMap entities={visibleEntities.filter((e) => e.position.kind === 'apartment')} transmitting={transmitting} activeChannel={activeChannel} onMove={(id, point) => patchEntity('apartment', id, { position: point })} />
      </div>
    </div> : <div className={`flex-1 relative overflow-hidden ${pendingAction?.map === 'city' ? 'cursor-crosshair' : ''}`}>
      <MapContainer center={[59.3183, 18.0706]} zoom={CITY_ZOOM_INITIAL} minZoom={CITY_ZOOM_MIN} maxZoom={CITY_ZOOM_MAX} style={{ height: '100%', width: '100%' }} className='z-0' whenReady={(event) => setCityMap(event.target)}>
        <TileLayer attribution='© OpenStreetMap contributors' url='https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png' />
        <CityClickCapture armed={pendingAction?.map === 'city'} onPick={(lat, lng) => applyPoint('city', { kind: 'city', lat, lng })} />
        {visibleEntities.filter((e) => e.position.kind === 'city').map((entity) => {
          const handlers: LeafletEventHandlerFnMap = { dragend: (evt) => { const ll = (evt.target as LeafletMarker).getLatLng(); patchEntity('city', entity.id, { position: { kind: 'city', lat: ll.lat, lng: ll.lng } }); } };
          return <Marker key={entity.id} draggable position={[entity.position.lat, entity.position.lng]} eventHandlers={handlers} icon={markerIcon({ color: entity.color, isActive: transmitting && activeChannel === entity.id, variant: entity.type })} />;
        })}
      </MapContainer>
    </div>}

    {settingsOpen && (
      <MapSettingsPanel
        config={mapConfig}
        pendingAction={pendingAction}
        setPendingAction={setPendingAction}
        setConfig={setMapConfig}
        onSave={saveDraft}
        onCancel={cancelDraftChanges}
        saving={saving}
        saveErrorMessage={saveErrorMessage}
        hasUnsavedChanges={hasUnsavedChanges}
        lastSavedAt={savedSnapshot.updatedAt}
      />
    )}
  </div>;
}

function ApartmentMap({ entities, transmitting, activeChannel, onMove }: { entities: ScenarioEntity[]; transmitting: boolean; activeChannel: string | null; onMove: (id: string, point: ScenarioPoint) => void }) {
  const [dragEntity, setDragEntity] = useState<string | null>(null);

  const moveEntity = (entityId: string, evt: React.PointerEvent<HTMLDivElement>) => {
    const container = evt.currentTarget.parentElement as HTMLDivElement;
    const rect = container.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((evt.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((evt.clientY - rect.top) / rect.height) * 100));
    onMove(entityId, { kind: 'apartment', xPct, yPct });
  };

  return <div className='relative h-full w-full overflow-hidden flex items-center justify-center'>
    <svg viewBox='0 0 100 100' className='block w-full h-full' preserveAspectRatio='xMidYMid meet'><rect x='0' y='0' width='100' height='100' fill='#e5e7eb' /><rect x='8' y='10' width='84' height='80' fill='#f8fafc' stroke='#5f6368' strokeWidth='2.4' /><line x1='43' y1='10' x2='43' y2='66' stroke='#6b7280' strokeWidth='1.3' /><line x1='66' y1='10' x2='66' y2='44' stroke='#6b7280' strokeWidth='1.3' /><line x1='8' y1='40' x2='66' y2='40' stroke='#6b7280' strokeWidth='1.3' /><line x1='8' y1='66' x2='92' y2='66' stroke='#6b7280' strokeWidth='1.3' /></svg>
    {entities.map((entity) => entity.position.kind === 'apartment' && <div key={entity.id} className='absolute z-30 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none' style={{ left: `${entity.position.xPct}%`, top: `${entity.position.yPct}%` }} onPointerDown={(evt) => { evt.stopPropagation(); evt.currentTarget.setPointerCapture(evt.pointerId); setDragEntity(entity.id); moveEntity(entity.id, evt); }} onPointerMove={(evt) => {
      if (dragEntity !== entity.id) return;
      evt.stopPropagation();
      moveEntity(entity.id, evt);
    }} onPointerUp={(evt) => { evt.stopPropagation(); if (evt.currentTarget.hasPointerCapture(evt.pointerId)) evt.currentTarget.releasePointerCapture(evt.pointerId); setDragEntity((current) => (current === entity.id ? null : current)); }} onPointerCancel={(evt) => { evt.stopPropagation(); if (evt.currentTarget.hasPointerCapture(evt.pointerId)) evt.currentTarget.releasePointerCapture(evt.pointerId); setDragEntity((current) => (current === entity.id ? null : current)); }}><PoliceUnitIcon color={entity.color} isActive={transmitting && activeChannel === entity.id} variant={entity.type} /></div>)}
  </div>;
}

function CityClickCapture({ armed, onPick }: { armed: boolean; onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (evt) => { if (armed) onPick(evt.latlng.lat, evt.latlng.lng); } });
  return null;
}

function MapSettingsPanel({
  config,
  pendingAction,
  setPendingAction,
  setConfig,
  onSave,
  onCancel,
  saving,
  saveErrorMessage,
  hasUnsavedChanges,
  lastSavedAt,
}: {
  config: MapScenarioConfig;
  pendingAction: PendingAction;
  setPendingAction: (next: PendingAction) => void;
  setConfig: React.Dispatch<React.SetStateAction<MapScenarioConfig>>;
  onSave: () => void;
  onCancel: () => void;
  saving: 'idle' | 'saving' | 'error';
  saveErrorMessage: string | null;
  hasUnsavedChanges: boolean;
  lastSavedAt: string;
}) {
  const startPick = (next: NonNullable<PendingAction>) => {
    setPendingAction(next);
  };

  const renderTab = (map: ScenarioMapKind) => {
    const entities = config.maps[map].entities;
    return <div className='space-y-2'>
      <div className='flex gap-2'>
        <button className='text-xs px-2 py-1 rounded border border-border' onClick={() => setConfig((prev) => ({ ...prev, maps: { ...prev.maps, [map]: { entities: [...prev.maps[map].entities, makeEntity(map, 'officer', prev.maps[map].entities)] } } }))}>Add Officer</button>
        <button className='text-xs px-2 py-1 rounded border border-border' onClick={() => setConfig((prev) => ({ ...prev, maps: { ...prev.maps, [map]: { entities: [...prev.maps[map].entities, makeEntity(map, 'car', prev.maps[map].entities)] } } }))}>Add Car</button>
      </div>
      {entities.map((entity) => <div key={entity.id} className='rounded border border-border p-2 space-y-2'>
        <div className='flex items-center gap-2'>
          <Input value={entity.label} onChange={(e) => setConfig((prev) => ({ ...prev, maps: { ...prev.maps, [map]: { entities: prev.maps[map].entities.map((x) => x.id === entity.id ? { ...x, label: e.target.value } : x) } } }))} />
          <input type='color' value={entity.color} onChange={(e) => setConfig((prev) => ({ ...prev, maps: { ...prev.maps, [map]: { entities: prev.maps[map].entities.map((x) => x.id === entity.id ? { ...x, color: e.target.value } : x) } } }))} />
          <button className='text-xs px-2 py-1 rounded border border-border' onClick={() => setConfig((prev) => ({ ...prev, maps: { ...prev.maps, [map]: { entities: prev.maps[map].entities.filter((x) => x.id !== entity.id) } } }))}>Delete</button>
        </div>
        <div className='grid grid-cols-2 gap-2 text-xs'>
          <label className='flex items-center justify-between'>Movement <Switch checked={entity.movement.enabled} onCheckedChange={(checked) => setConfig((prev) => ({ ...prev, maps: { ...prev.maps, [map]: { entities: prev.maps[map].entities.map((x) => x.id === entity.id ? { ...x, movement: { ...x.movement, enabled: checked } } : x) } } }))} /></label>
          <label className='flex items-center justify-between'>Route <Switch checked={entity.route.enabled} onCheckedChange={(checked) => setConfig((prev) => ({ ...prev, maps: { ...prev.maps, [map]: { entities: prev.maps[map].entities.map((x) => x.id === entity.id ? { ...x, route: { ...x.route, enabled: checked } } : x) } } }))} /></label>
        </div>
        <div className='text-xs' title='Movement speed is globally scaled to 33% for finer low-speed control.'>Speed {entity.movement.speed.toFixed(1)} (scaled ×{MOVEMENT_SPEED_SCALE.toFixed(2)})<Slider min={SPEED_SLIDER_MIN} max={SPEED_SLIDER_MAX} step={SPEED_SLIDER_STEP} value={[entity.movement.speed]} onValueChange={(val) => setConfig((prev) => ({ ...prev, maps: { ...prev.maps, [map]: { entities: prev.maps[map].entities.map((x) => x.id === entity.id ? { ...x, movement: { ...x.movement, speed: val[0] } } : x) } } }))} /></div>
        <div className='flex gap-1 flex-wrap'>
          <button className={`text-xs px-2 py-1 rounded border ${pendingAction?.entityId === entity.id && pendingAction?.field === 'position' ? 'border-primary text-primary' : 'border-border'}`} onClick={() => startPick({ map, entityId: entity.id, field: 'position' })}>Set Position</button>
          <button className={`text-xs px-2 py-1 rounded border ${pendingAction?.entityId === entity.id && pendingAction?.field === 'movement' ? 'border-primary text-primary' : 'border-border'}`} onClick={() => startPick({ map, entityId: entity.id, field: 'movement', step: 1 })}>Movement</button>
        </div>
      </div>)}
    </div>;
  };

  return (
    <div className='absolute inset-y-0 right-0 z-[1000] w-[420px] max-w-[95vw] border-l border-border bg-card/95 backdrop-blur p-3 overflow-y-auto'>
      <div className='flex items-center justify-between mb-2'>
        <div>
          <h3 className='text-sm font-semibold'>Map Settings</h3>
          <p className='text-[10px] text-muted-foreground'>Last saved {new Date(lastSavedAt).toLocaleTimeString()} · {hasUnsavedChanges ? 'Unsaved changes' : 'All changes saved'}</p>
        </div>
        <button className='p-1 rounded border border-border hover:bg-accent' onClick={onCancel}><X className='w-3 h-3' /></button>
      </div>

      <Tabs defaultValue='apartment'>
        <TabsList><TabsTrigger value='apartment'>Apartment</TabsTrigger><TabsTrigger value='city'>City</TabsTrigger></TabsList>
        <TabsContent value='apartment'>{renderTab('apartment')}</TabsContent>
        <TabsContent value='city'>{renderTab('city')}</TabsContent>
      </Tabs>

      <div className='sticky bottom-0 pt-3 mt-3 border-t border-border bg-card/95'>
        <div className='flex items-center justify-end gap-2'>
          <button className='text-xs px-3 py-1.5 rounded border border-border hover:bg-accent' onClick={onCancel}>Cancel</button>
          <button className='text-xs px-3 py-1.5 rounded border border-primary bg-primary text-primary-foreground disabled:opacity-50' onClick={onSave} disabled={!hasUnsavedChanges || saving === 'saving'}>{saving === 'saving' ? 'Saving…' : 'Save'}</button>
        </div>
        {saving === 'error' && <p className='text-[10px] text-destructive mt-2'>Failed to save map config{saveErrorMessage ? `: ${saveErrorMessage}` : '.'}</p>}
      </div>
    </div>
  );
}
