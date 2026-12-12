import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { FilterState, User } from '../types';
import { fetchUserById, fetchUsers, setUserStatus } from '../api/userApi';

export const useUserManagement = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [userToToggle, setUserToToggle] = useState<User | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [filters, setFilters] = useState<FilterState>({
    keyword: '',
    role: 'All',
    status: 'All',
  });

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const result = await fetchUsers({
        page,
        size,
        keyword: filters.keyword || undefined,
        role: filters.role,
        status: filters.status,
      });

      setUsers(result.items)
      setTotalElements(result.totalElements);
      setTotalPages(result.totalPages);
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response) {
        const status = err.response.status;

        switch (status) {
          case 403:
            console.error(
              '[UserManagement] 403 FORBIDDEN – You do not have permission to view the user list.',
              err.response.data,
            );
            setError('You do not have permission to access the user list.');
            break;
          default:
            console.error(
              `[UserManagement] Unexpected HTTP ${status}`,
              err.response.data,
            );
            setError(`An unexpected error occurred (HTTP ${status}).`);
        }
      } else {
        console.error('[UserManagement] Network / unknown error', err);
        setError('Unable to connect to the server. Please check your network.');
      }

      setUsers([]);
      setTotalElements(0);
      setTotalPages(0);
    } finally {
      setIsLoading(false);
    }
  }, [page, size, filters]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const loadUserById = useCallback(async (userId: string) => {
    setIsDetailLoading(true);
    setError(null);
    try {
      const detail = await fetchUserById(userId);
      setSelectedUser(detail);
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response) {
        const status = err.response.status;
        if (status === 403) {
          setError('You do not have permission to view user details.');
        } else if (status === 404) {
          setError('User not found.');
          setSelectedUser(null);
        } else {
          setError(`Failed to load user details (HTTP ${status}).`);
        }
      } else {
        setError('Unable to connect to the server. Please check your network.');
      }
    } finally {
      setIsDetailLoading(false);
    }
  }, []);

  const handleSelectUser = useCallback(
    (user: User | null) => {
      if (!user) {
        setSelectedUser(null);
        return;
      }
      setSelectedUser(user);
      void loadUserById(user.id);
    },
    [loadUserById],
  );

  // Support opening/refreshing directly with ?userId=<uuid> in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlUserId = params.get('userId');
    if (urlUserId) {
      void loadUserById(urlUserId);
    }
  }, [loadUserById]);

  const handleFilterChange = (newFilters: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...newFilters }));
    setPage(0);
  };

  const handleSizeChange = (newSize: number) => {
    setSize(newSize);
    setPage(0);
  };

  const promptToggleStatus = (user: User) => {
    setUserToToggle(user);
    setIsModalOpen(true);
  };

  const confirmToggleStatus = async () => {
    if (!userToToggle) return;
    const newStatus = userToToggle.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    
    try{
      // CALL API
      setUserStatus(userToToggle.id, newStatus);
      
      setUserToToggle(prev => (prev ? { ...prev, status: newStatus } : null));
      
      setUsers((prev) =>
        prev.map((u) => (u.id === userToToggle.id ? { ...u, status: newStatus } : u))
      );
  
      if (selectedUser?.id === userToToggle.id) {
        setSelectedUser((prev) => (prev ? { ...prev, status: newStatus } : null));
      }

    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response) {
        const status = err.response.status;
        switch (status) {
          case 400:
            console.error(
              '[UserManagement] 400 VALIDATION_ERROR (including own account).',
              err.response.data,
            );
            setError('Validation Error.');
            break;
          case 403:
              console.error(
                '[UserManagement] 403 FORBIDDEN.',
                err.response.data,
              );
              setError('Forbidden');
              break;
            case 404:
                console.error(
                  '[UserManagement] 404 USER_NOT_FOUND.',
                  err.response.data,
                );
                setError('User not found!');
                break;
          default:
            console.error(
              `[UserManagement] Unexpected HTTP ${status}`,
              err.response.data,
            );
            setError(`An unexpected error occurred (HTTP ${status}).`);
        }
      } else {
        console.error('[UserManagement] Network / unknown error', err);
        setError('Unable to connect to the server. Please check your network.');
      }
    } finally {
      setUserToToggle(null);
    }
  };

  return {
    users,
    filteredUsers: users,
    filters,
    selectedUser,
    userToToggle,
    isModalOpen,
    isLoading,
    isDetailLoading,
    error,
    page,
    totalPages,
    totalElements,
    size,
    setSize: handleSizeChange,
    handleFilterChange,
    handleSelectUser,
    loadUserById,
    promptToggleStatus,
    confirmToggleStatus,
    setIsModalOpen,
    setPage,
    loadUsers,
  };
};
