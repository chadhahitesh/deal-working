import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { HOSTED } from './api.js';
import Login from './pages/Login.jsx';
import DealCalculator from './pages/DealCalculator.jsx';
import Deals from './pages/Deals.jsx';
import KittyReport from './pages/KittyReport.jsx';
import Billing from './pages/Billing.jsx';
import PriceList from './pages/PriceList.jsx';
import Admin from './pages/admin/Admin.jsx';
import Account from './pages/Account.jsx';

function Shell({ children }) {
  const { user, logout, isManager } = useAuth();
  return (
    <>
      <header className="topbar">
        <div className="brand">Kundan Hyundai <small>Deal Desk</small></div>
        <nav>
          <NavLink to="/deal">New deal</NavLink>
          <NavLink to="/deals">{isManager ? 'Deals & approvals' : 'My deals'}</NavLink>
          <NavLink to="/billing">Billing</NavLink>
          <NavLink to="/pricelist">Price list</NavLink>
          {isManager && <NavLink to="/kitty">Max kitty</NavLink>}
          {isManager && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="who">
          {HOSTED ? <span>{user.name} · {user.role === 'sc' ? 'Sales consultant' : user.role === 'manager' ? 'Manager' : 'Admin'}</span>
            : <NavLink to="/account" style={{ color: '#fff' }}>{user.name} · {user.role === 'sc' ? 'Sales consultant' : user.role === 'manager' ? 'Manager' : 'Admin'}</NavLink>}
          {!HOSTED && <button onClick={logout}>Sign out</button>}
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
export default function App() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Routes><Route path="*" element={<Login />} /></Routes>;
  return (
    <Shell>
      <Routes>
        <Route path="/deal" element={<DealCalculator />} />
        <Route path="/deals" element={<Deals />} />
        <Route path="/kitty" element={user.role !== 'sc' ? <KittyReport /> : <Navigate to="/deal" />} />
        <Route path="/billing" element={<Billing />} />
        <Route path="/pricelist" element={<PriceList />} />
        <Route path="/admin/*" element={user.role !== 'sc' ? <Admin /> : <Navigate to="/deal" />} />
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/deal" />} />
      </Routes>
    </Shell>
  );
}
