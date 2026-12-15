import { useEffect, useState } from 'react';
import versionData from '../version.json';
import './VersionInfo.css';

interface VersionData {
  version: string;
  lastUpdated: string;
  description: string;
}

export const VersionInfo = () => {
  const [version, setVersion] = useState<VersionData | null>(null);

  useEffect(() => {
    setVersion(versionData as VersionData);
  }, []);

  if (!version) return null;

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('ja-JP', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  return (
    <div className="version-info">
      <span className="version-label">Version {version.version}</span>
      <span className="version-divider">•</span>
      <span className="version-date">更新日: {formatDate(version.lastUpdated)}</span>
    </div>
  );
};
