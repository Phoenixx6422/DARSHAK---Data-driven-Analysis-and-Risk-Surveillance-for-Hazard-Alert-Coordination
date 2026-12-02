"""
Unit Tests for Layer 3 Multi-Hazard SafetyScore Aggregator
Integration: Mune Harshvardhan Jagdish (ML/Hazard Research) & Yash Raj (Integration)
Architectural Rule: ZERO Disaster Management Authority intervention or manual approval allowed.
"""
import pytest
import os
import sys

# Ensure ml_engine on path
ml_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "ml_engine"))
if ml_path not in sys.path:
    sys.path.insert(0, ml_path)

from risk_engine.aggregator import (
    assess_location_risk,
    get_system_status,
    _map_combined_risk_to_level
)

def test_risk_level_mapping_boundaries():
    """Equivalence partitioning & boundary value testing for risk levels."""
    assert _map_combined_risk_to_level(0.0) == "Low"
    assert _map_combined_risk_to_level(24.9) == "Low"
    assert _map_combined_risk_to_level(25.0) == "Moderate"
    assert _map_combined_risk_to_level(49.9) == "Moderate"
    assert _map_combined_risk_to_level(50.0) == "High"
    assert _map_combined_risk_to_level(74.9) == "High"
    assert _map_combined_risk_to_level(75.0) == "Critical"
    assert _map_combined_risk_to_level(100.0) == "Critical"

def test_aggregator_location_risk_schema():
    """Verify aggregator returns comprehensive multi-hazard assessment."""
    loc = {"lat": 16.216, "lon": 77.356, "name": "Raichur"}
    assessment = assess_location_risk(loc)

    assert "safety_score" in assessment
    assert "combined_risk_score" in assessment
    assert "risk_level" in assessment
    assert "dominant_hazard" in assessment
    assert "system_governance" in assessment
    
    # Mathematical invariant: SafetyScore = 100 - combined_risk
    assert round(assessment["safety_score"] + assessment["combined_risk_score"]) == 100

def test_aggregator_zero_authority_intervention():
    """Critical architectural requirement: authority approval must be strictly False."""
    loc = {"lat": 17.0, "lon": 82.0, "name": "Coastal Zone"}
    assessment = assess_location_risk(loc)
    
    governance = assessment["system_governance"]
    assert governance["authority_approval_required"] is False
    assert governance["workflow_type"] == "fully_automated"

def test_system_status_operational():
    """Verify that both cyclone and flood hazard pipelines are reported active."""
    status = get_system_status()
    assert status["status"] == "operational"
    assert "hazard_cyclone" in status["active_pipelines"]
    assert "hazard_flood" in status["active_pipelines"]
