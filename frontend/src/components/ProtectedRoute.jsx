import { Navigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import { Skeleton } from './Skeleton';

const ProtectedRoute = ({ children }) => {
    const { isAuthenticated, loading } = useAuthStore();

    if (loading) {
        return (
            <div className="h-screen w-full flex items-center justify-center bg-white">
                <Skeleton className="w-8 h-8 rounded-full" />
            </div>
        );
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" replace />;
    }

    return children;
};

export default ProtectedRoute;
