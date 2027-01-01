import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-md border border-[#FF991F]/40 bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#FF991F] dark:text-[#F5CD47]" />
      <span>Sin conexión · Mostrando datos en caché</span>
    </div>
  );
};
