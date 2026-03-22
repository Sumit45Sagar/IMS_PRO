function Settings() {
  const handleBackup = async () => {
    const res = await window.api.backupDB();
    alert("Backup saved:\n" + res);
  };

  const handleRestore = async () => {
    const res = await window.api.restoreDB();
    alert(res);
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Settings</h2>
          <p className="page-sub">Data safety and operational maintenance tools.</p>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Backup</h3>
          <p className="page-sub">
            Export the latest database snapshot for secure archival.
          </p>
          <div className="action-row" style={{ marginTop: 12 }}>
            <button className="btn" onClick={handleBackup}>
              Backup Data
            </button>
          </div>
        </div>

        <div className="card">
          <h3>Restore</h3>
          <p className="page-sub">
            Import a previously saved backup to recover your records.
          </p>
          <div className="action-row" style={{ marginTop: 12 }}>
            <button className="btn btn-secondary" onClick={handleRestore}>
              Restore Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Settings;