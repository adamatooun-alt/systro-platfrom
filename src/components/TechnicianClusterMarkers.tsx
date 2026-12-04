import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  type Cluster,
  type ClusterStats,
  type Marker,
  MarkerClusterer,
  SuperClusterAlgorithm,
} from '@googlemaps/markerclusterer';
import { Technician } from '../types';

export interface TechnicianClusterMarkersProps {
  technicians: Technician[];
  mapPctToLatLng: (latPct: number, lngPct: number) => { lat: number; lng: number };
  lang: 'ar' | 'en' | 'he';
  excludedTechnicianId?: string | null;
  onSelectTechnician?: (tech: Technician) => void;
}

interface TechnicianMarkerItemProps {
  tech: Technician;
  position: google.maps.LatLngLiteral;
  title: string;
  onClick: (tech: Technician) => void;
  setMarkerRef: (marker: Marker | null, key: string) => void;
}

const TechnicianMarkerItem: React.FC<TechnicianMarkerItemProps> = ({
  tech,
  position,
  title,
  onClick,
  setMarkerRef,
}) => {
  const handleClick = useCallback(() => {
    onClick(tech);
  }, [onClick, tech]);

  const ref = useCallback(
    (marker: google.maps.marker.AdvancedMarkerElement | null) => {
      setMarkerRef(marker, tech.id);
    },
    [setMarkerRef, tech.id]
  );

  const isOnline = tech.isOnline !== false;

  return (
    <AdvancedMarker
      ref={ref}
      position={position}
      title={title}
      onClick={handleClick}
    >
      <Pin
        background={isOnline ? '#3B82F6' : '#64748B'}
        borderColor={isOnline ? '#1D4ED8' : '#334155'}
        glyphColor="#FFFFFF"
      />
    </AdvancedMarker>
  );
};

/**
 * Renders clustered technician AdvancedMarkers using @vis.gl/react-google-maps
 * and @googlemaps/markerclusterer to maintain smooth performance with large fleets.
 */
export const TechnicianClusterMarkers: React.FC<TechnicianClusterMarkersProps> = ({
  technicians,
  mapPctToLatLng,
  lang,
  excludedTechnicianId = null,
  onSelectTechnician,
}) => {
  const map = useMap();
  const markerLibrary = useMapsLibrary('marker');

  // Use a plain Record dictionary (not `new Map()`) to avoid shadowing the React Map component
  const [markers, setMarkers] = useState<Record<string, Marker>>({});
  const [selectedTechId, setSelectedTechId] = useState<string | null>(null);

  const visibleTechnicians = useMemo(() => {
    return technicians.filter((tech) => {
      if (!tech || !tech.id) return false;
      if (excludedTechnicianId && tech.id === excludedTechnicianId) return false;
      return typeof tech.lat === 'number' && typeof tech.lng === 'number';
    });
  }, [technicians, excludedTechnicianId]);

  const selectedTech = useMemo(
    () =>
      selectedTechId
        ? visibleTechnicians.find((t) => t.id === selectedTechId) ?? null
        : null,
    [visibleTechnicians, selectedTechId]
  );

  const clusterer = useMemo(() => {
    if (!map || !markerLibrary) return null;

    return new MarkerClusterer({
      map,
      algorithm: new SuperClusterAlgorithm({
        radius: 75,
        maxZoom: 16,
      }),
      renderer: {
        render: ({ count, position }: Cluster, stats: ClusterStats) => {
          const isDense = count > Math.max(8, stats.clusters.markers.mean);
          const sizePx = count >= 50 ? 52 : count >= 10 ? 44 : 38;

          const badge = document.createElement('div');
          badge.className =
            'flex items-center justify-center rounded-full font-black text-white shadow-lg border-2 border-white cursor-pointer select-none transition-transform hover:scale-110';
          badge.style.width = `${sizePx}px`;
          badge.style.height = `${sizePx}px`;
          badge.style.backgroundColor = isDense ? '#F59E0B' : '#2563EB';
          badge.style.fontSize = '13px';
          badge.textContent = String(count);

          const clusterMarker = new markerLibrary.AdvancedMarkerElement({
            position,
            zIndex: 1000 + count,
          });
          clusterMarker.append(badge);
          return clusterMarker;
        },
      },
    });
  }, [map, markerLibrary]);

  useEffect(() => {
    return () => {
      if (clusterer) {
        clusterer.clearMarkers();
        clusterer.setMap(null);
      }
    };
  }, [clusterer]);

  const setMarkerRef = useCallback((marker: Marker | null, key: string) => {
    setMarkers((prev) => {
      if ((marker && prev[key] === marker) || (!marker && !prev[key])) {
        return prev;
      }

      if (marker) {
        return { ...prev, [key]: marker };
      }

      const { [key]: _removed, ...rest } = prev;
      return rest;
    });
  }, []);

  useEffect(() => {
    if (!clusterer) return;
    clusterer.clearMarkers();
    const activeMarkers = Object.values(markers);
    if (activeMarkers.length > 0) {
      clusterer.addMarkers(activeMarkers);
    }
  }, [clusterer, markers]);

  const handleMarkerClick = useCallback(
    (tech: Technician) => {
      setSelectedTechId(tech.id);
      if (onSelectTechnician) {
        onSelectTechnician(tech);
      }
    },
    [onSelectTechnician]
  );

  const handleInfoWindowClose = useCallback(() => {
    setSelectedTechId(null);
  }, []);

  return (
    <>
      {visibleTechnicians.map((tech) => (
        <TechnicianMarkerItem
          key={tech.id}
          tech={tech}
          position={mapPctToLatLng(tech.lat, tech.lng)}
          title={lang === 'ar' ? tech.arName || tech.name : tech.name}
          onClick={handleMarkerClick}
          setMarkerRef={setMarkerRef}
        />
      ))}

      {selectedTech && markers[selectedTech.id] && (
        <InfoWindow
          anchor={markers[selectedTech.id] as google.maps.marker.AdvancedMarkerElement}
          onCloseClick={handleInfoWindowClose}
        >
          <div
            className="p-1.5 min-w-[160px] text-slate-900 font-sans"
            dir={lang === 'ar' || lang === 'he' ? 'rtl' : 'ltr'}
          >
            <p className="font-bold text-sm leading-tight">
              {lang === 'ar' ? selectedTech.arName || selectedTech.name : selectedTech.name}
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              {lang === 'ar'
                ? selectedTech.arCarModel || selectedTech.carModel
                : selectedTech.carModel}
            </p>
            <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] font-semibold">
              <span className="text-amber-600">★ {selectedTech.rating ?? 5.0}</span>
              <span
                className={
                  selectedTech.isOnline !== false ? 'text-emerald-600' : 'text-slate-400'
                }
              >
                {selectedTech.isOnline !== false
                  ? lang === 'ar'
                    ? 'متاح الآن'
                    : lang === 'he'
                    ? 'זמין כעת'
                    : 'Online'
                  : lang === 'ar'
                  ? 'غير متاح'
                  : lang === 'he'
                  ? 'לא זמין'
                  : 'Offline'}
              </span>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export default TechnicianClusterMarkers;
