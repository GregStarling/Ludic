using System.Collections.Generic;
using Ludic;
using UnityEngine;

/// <summary>A tiny game whose rules run in fixed steps, so a recording of it must end the same way when played again.</summary>
public class LudicTestRunner : MonoBehaviour
{
    /// <summary>The engine test sets this to see an error in a driven step come back with its place.</summary>
    public static bool Explode;
    private const int RestartAfterSteps = 30;
    private float _x;
    private int _jumps;
    private bool _over;
    private int _restartIn;

    private void Start()
    {
        LudicBridge.Instance.StateProvider = () => new Dictionary<string, object> { ["x"] = _x, ["jumps"] = _jumps, ["over"] = _over };
        LudicBridge.Instance.ResetRequested += seed => Restart(null);
    }

    private void Restart(string reason)
    {
        _x = 0f;
        _jumps = 0;
        _over = false;
        _restartIn = 0;
        LudicBridge.Instance.TrackAttemptStart(reason);
    }

    // A press is read here, between the steps, as many games do.
    private void Update()
    {
        if (LudicInput.JumpPressed) _jumps++;
    }

    private void FixedUpdate()
    {
        if (_over)
        {
            // After a failure the game starts again by itself, as many games do.
            if (_restartIn > 0 && --_restartIn == 0) Restart(LudicBridge.ByItself);
            return;
        }
        if (Explode && _x > 0.5f) throw new System.InvalidOperationException("test explosion on purpose");
        _x += LudicInput.Horizontal * LudicBridge.Instance.GetParam("moveSpeed", 100f) / 100f * Time.fixedDeltaTime;
        if (_x >= 2f || _x <= -1f)
        {
            _over = true;
            if (_x <= -1f) _restartIn = RestartAfterSteps;
            LudicBridge.Instance.TrackEvent(_x >= 2f ? "attempt_win" : "attempt_fail");
        }
    }
}
