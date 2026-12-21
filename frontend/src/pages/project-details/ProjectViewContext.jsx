import { createContext, useContext } from 'react';

const ProjectViewContext = createContext(null);

export function ProjectViewProvider({ value, children }) {
    return (
        <ProjectViewContext.Provider value={value}>
            {children}
        </ProjectViewContext.Provider>
    );
}

export function useProjectView() {
    const value = useContext(ProjectViewContext);
    if (!value) {
        throw new Error('useProjectView must be used inside ProjectViewProvider');
    }
    return value;
}
