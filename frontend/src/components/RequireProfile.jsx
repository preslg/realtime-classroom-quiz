import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { DotLoading } from "antd-mobile";
import { useUserProfile } from "../context/UserProfileContext";

export default function RequireProfile({ children }) {
    const { profile, loading } = useUserProfile();
    const location = useLocation();

    if (loading) {
        return (
            <div style={{ padding: 48, textAlign: "center", color: "#8c8c8c" }}>
                <DotLoading color="primary" />
            </div>
        );
    }

    if (!profile) {
        return (
            <Navigate
                to="/profile/setup"
                replace
                state={{ from: location }}
            />
        );
    }

    return children;
}